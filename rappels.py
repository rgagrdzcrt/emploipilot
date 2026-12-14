"""ZCRT — rappels de session, par ntfy.

Lancé toutes les demi-heures (à 7 et 37) par .github/workflows/rappels.yml : planification GitHub, et réveil
externe qui lance le workflow (GitHub saute beaucoup de passages planifiés). Lit les candidatures du gist de
synchronisation (zcrt-suivi.json, mis à jour par le site peu après chaque modification). Objectif : deux sessions
de 30 candidatures par jour (60 au total), à l'heure de Paris (60 depuis le 14/12/2026, avant 2 × 25). Envoie :
- une invitation chaque jour, au premier passage après 9 h ;
- un rappel toutes les 30 min entre 9 h et 21 h 59 tant que la journée n'est pas bouclée, sur un ton de coach
  qui insiste (et plus fort le soir) : messages variés selon l'heure, l'avancement et la série de jours ;
- un message à la fin de la session 1 (30) et à la fin de la journée (60) ;
- pour chaque entretien daté sur le site (interviewAt, heure de Paris) : un rappel la veille à partir de 18 h,
  puis un autre dans les 2 h qui précèdent (14/12/2026) ;
- le bilan de la semaine, le dimanche au premier passage après 19 h (14/12/2026).
Ce qui a déjà été envoyé est gardé dans zcrt-rappels.json, dans le même gist (« iv » et « week » d'un jour à l'autre).

SESSION_GOAL et SESSIONS reprennent le réglage du site (pilot.js : objectif d'une session, GOAL_SESSIONS).
Si l'objectif d'une session change dans « Mes infos », le site change mais ce script garde 30 : à aligner à la main
(les messages suivent SESSION_GOAL et DAY_GOAL : {goal} et {day}).

Lancer : python rappels.py   |   tests : python -m unittest discover -s tests -p "test_rappels.py"
"""
import json
import os
from datetime import date, datetime, timedelta
from typing import NamedTuple
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

import mail

RAPPELS_FILE = "zcrt-rappels.json"
PARIS = "Europe/Paris"
SESSION_GOAL = 30     # candidatures par session (14/12/2026, avant 25)
SESSIONS = 2          # sessions par jour
DAY_GOAL = SESSION_GOAL * SESSIONS
HOURS = range(9, 22)  # rappels entre 9 h et 21 h 59, heure de Paris
EVENING = 18          # à partir de 18 h, les rappels passent en priorité haute
# Les passages ont lieu toutes les 30 min : ce minimum évite seulement deux rappels coup sur coup quand deux
# lancements tombent ensemble (planification GitHub et réveil externe).
NUDGE_GAP = 20 * 60


class Rappel(NamedTuple):
    key: str        # « invite », « nudge », « session1 » ou « done »
    tag: str        # émoji ntfy affiché devant le titre
    title: str
    message: str
    urgent: bool = False


# Messages des rappels, par avancement (zero : rien envoyé, s1 : session 1 en cours, s2 : session 2) et moment.
# Chaque passage en prend un différent ; {sent} : envoyées aujourd'hui, {left} : restantes pour la session en cours.
INVITES = (
    ("sunrise", "Nouvelle journée, nouvelles candidatures", "Au programme : 2 sessions de {goal}. On attaque la première ?"),
    ("dart", "Objectif du jour : {day}", "2 sessions de {goal} candidatures. La première commence quand tu veux… genre maintenant."),
    ("coffee", "Café, puis session 1", "{goal} candidatures pour lancer la journée, {goal} de plus après. C'est parti ?"),
)
INVITE_STARTED = ("muscle", "Déjà {sent} au compteur",
                  "Encore {left} pour finir la session 1, puis {goal} pour la session 2. Tu gères.")
NUDGES = {
    ("zero", "matin"): (
        ("alarm_clock", "C'est l'heure de ta session", "Session 1 : 0/{goal}. Ouvre tes offres, on y va."),
        ("point_right", "Psst… ta session 1", "{goal} candidatures et ta matinée est réussie. Allez, la première !"),
        ("coffee", "Le café est bu ?", "Alors c'est l'heure : session 1, 0/{goal}."),
        ("dart", "Mission du matin", "{goal} candidatures. Tu les fais, je me tais. Marché conclu ?"),
    ),
    ("zero", "aprem"): (
        ("eyes", "Toujours 0/{goal}…", "Ce n'est pas que je te surveille, mais tes offres t'attendent depuis ce matin."),
        ("sweat_smile", "Je vais continuer, tu sais", "Une session de {goal} et je te laisse tranquille. Promis."),
        ("hourglass_flowing_sand", "La journée avance", "Toujours aucune candidature. Commence par une seule, la suite viendra."),
        ("pleading_face", "Tes offres se sentent seules", "Elles attendent ta candidature depuis ce matin. Juste une session ?"),
        ("point_right", "Allez, 10 minutes", "Pas besoin d'y passer l'après-midi : lance la session 1, on verra après."),
    ),
    ("zero", "soir"): (
        ("rotating_light", "Alerte journée vide", "0/{goal} aujourd'hui. Une session ce soir et la journée est sauvée."),
        ("triumph", "On ne lâche rien", "Il reste quelques heures. Lance ta session 1, même courte."),
        ("loudspeaker", "Appel du soir", "Tes {goal} candidatures ne vont pas s'envoyer toutes seules. Maintenant ?"),
        ("crescent_moon", "Avant de dormir…", "Une session de {goal} et tu te couches avec une journée réussie."),
        ("sweat_smile", "Je ne vais pas te lâcher", "Toujours 0/{goal}. Une session et je te laisse tranquille ce soir."),
    ),
    ("s1", "jour"): (
        ("muscle", "Session 1 : {sent}/{goal}", "Plus que {left}. C'est lancé, ne t'arrête pas maintenant !"),
        ("fire", "Ça chauffe !", "{sent}/{goal} : encore {left} et la session 1 est bouclée."),
        ("point_right", "Ne laisse pas ta session en plan", "{sent} faites, {left} à faire. On finit ?"),
        ("zap", "Continue sur ta lancée", "{sent}/{goal}. Encore {left} et la moitié de la journée est faite."),
    ),
    ("s1", "soir"): (
        ("hourglass_flowing_sand", "Finis ta session 1", "{sent}/{goal}. Encore {left} avant la fin de la journée !"),
        ("triumph", "Allez, on termine", "Session 1 à {sent}/{goal}. Plus que {left}, c'est faisable ce soir."),
        ("fire", "Ne casse pas ton élan", "{sent} candidatures aujourd'hui. Encore {left} pour finir la session 1."),
    ),
    ("s2", "jour"): (
        ("rocket", "Session 2 : {sent}/{day}", "Session 1 faite ✅ Encore {left} pour boucler la journée."),
        ("dart", "Plus qu'une session", "Le plus dur est fait. Encore {left} candidatures et c'est gagné."),
        ("zap", "La session 2 t'attend", "{sent} aujourd'hui, bravo. Mais l'objectif, c'est {day} : encore {left} !"),
        ("muscle", "À mi-parcours", "{sent} candidatures, c'est déjà bien. Encore {left} pour finir en beauté."),
    ),
    ("s2", "soir"): (
        ("crescent_moon", "Termine en beauté", "{sent}/{day}. Encore {left} et la journée est bouclée."),
        ("triumph", "Si près du but", "Plus que {left} pour tes 2 sessions. Tu ne vas pas t'arrêter là ?"),
        ("hourglass_flowing_sand", "Dernière ligne droite", "{sent}/{day} : encore {left} avant ce soir !"),
    ),
}


def paris_now():
    return datetime.now(ZoneInfo(PARIS))


def sent_today(entries, today):
    """Candidatures dont la date d'envoi (appliedDate, comme sur le site) est aujourd'hui."""
    return sum(1 for entry in (entries or {}).values() if entry.get("appliedDate") == today)


def day_streak(entries, today):
    """Jours d'affilée avec au moins une candidature, comme la série du site (fun.js, dayStreak) : aujourd'hui
    compte s'il y a déjà une candidature, sinon la série court jusqu'à hier (elle tient jusqu'à la fin du jour)."""
    days = {entry.get("appliedDate") for entry in (entries or {}).values() if entry.get("appliedDate")}
    day = date.fromisoformat(today)
    if today not in days:
        day -= timedelta(days=1)
    n = 0
    while day.isoformat() in days:
        n += 1
        day -= timedelta(days=1)
    return n


def new_day(state, today):
    """État du jour : repart de zéro quand la date a changé."""
    if state.get("date") == today:
        return {"date": today, "done": list(state.get("done") or []), "last_nudge": state.get("last_nudge")}
    return {"date": today, "done": [], "last_nudge": None}


def nudge_due(now, last):
    """Un rappel par passage (toutes les 30 min), sauf si le précédent date de moins de 20 min."""
    return last is None or now.timestamp() - last >= NUDGE_GAP


def pick(options, now):
    """Un message différent à chaque demi-heure, et d'un jour à l'autre."""
    return options[(now.date().toordinal() + now.hour * 2 + now.minute // 30) % len(options)]


def fill(text, sent):
    left = SESSION_GOAL - sent if sent < SESSION_GOAL else DAY_GOAL - sent
    return text.format(sent=sent, left=left, goal=SESSION_GOAL, day=DAY_GOAL)


def invite(sent, now, streak):
    if sent:
        tag, title, message = INVITE_STARTED
    else:
        tag, title, message = pick(INVITES, now)
        if streak >= 2:
            message += f" Ta série de {streak} jours compte sur toi 🔥"
    return Rappel("invite", tag, fill(title, sent), fill(message, sent))


def nudge(sent, now, streak):
    soir = now.hour >= EVENING
    if sent == 0:
        key = ("zero", "soir" if soir else "aprem" if now.hour >= 12 else "matin")
    else:
        key = ("s1" if sent < SESSION_GOAL else "s2", "soir" if soir else "jour")
    tag, title, message = pick(NUDGES[key], now)
    if sent == 0 and streak >= 2 and now.hour >= 12:  # l'après-midi, la série de jours commence à être en danger
        message += f" 🔥 Série de {streak} jours en jeu."
    return Rappel("nudge", tag, fill(title, sent), fill(message, sent), urgent=soir)


def plan(sent, now, state, streak=0):
    """Rappels à envoyer maintenant : au plus un par passage.

    sent : candidatures envoyées aujourd'hui ; now : heure de Paris ; state : voir new_day ;
    streak : jours d'affilée avec au moins une candidature (voir day_streak).
    """
    done, last = state["done"], state["last_nudge"]
    if sent >= DAY_GOAL:
        if "done" in done:
            return []
        serie = f"Série : {streak} jours 🔥" if streak >= 2 else "Ta série commence 🔥"
        return [Rappel("done", "trophy", "Journée bouclée !",
                       f"{sent} candidatures, tes {SESSIONS} sessions sont faites. {serie} À demain !")]
    if sent >= SESSION_GOAL and "session1" not in done:
        return [Rappel("session1", "white_check_mark", "Session 1 bouclée !",
                       f"{sent} candidatures ! Petite pause, puis session 2 : encore {DAY_GOAL - sent}.")]
    if "invite" not in done and sent < SESSION_GOAL and now.hour in HOURS:
        return [invite(sent, now, streak)]
    if now.hour in HOURS and nudge_due(now, last):
        return [nudge(sent, now, streak)]
    return []


IV_EVE_HOUR = 18           # rappel de la veille, à partir de 18 h
IV_BEFORE = timedelta(hours=2, minutes=15)  # rappel du jour : dans les 2 h qui précèdent (passages toutes les 30 min)
WEEK_HOUR = 19             # bilan du dimanche, à partir de 19 h
JOURS = ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche")


def interview_time(entry, tz):
    """Date et heure de l'entretien (champ interviewAt du site, « 2026-12-16T14:00 », heure de Paris), ou None.
    tz : fuseau de Paris (celui de paris_now)."""
    if entry.get("status") != "Entretien" or not entry.get("interviewAt"):
        return None
    try:
        return datetime.fromisoformat(str(entry["interviewAt"])[:16]).replace(tzinfo=tz)
    except ValueError:
        return None


def heure(moment):
    return f"{moment.hour} h" + (f" {moment.minute:02d}" if moment.minute else "")


def interview_rappels(entries, now, sent):
    """Rappels d'entretien à envoyer maintenant : la veille dès 18 h, puis dans les 2 h qui précèdent.
    sent : clés déjà envoyées (« id|interviewAt|veille ») ; un entretien déplacé repart de zéro."""
    out = []
    for entry in (entries or {}).values():
        when = interview_time(entry, now.tzinfo)
        if not when or when <= now:
            continue
        who = entry.get("company") or "l'entreprise"
        poste = entry.get("title") or "le poste"
        lieu = (entry.get("interviewInfo") or entry.get("location") or "").strip()
        base = f"{entry.get('id')}|{entry.get('interviewAt')}"
        if when - now <= IV_BEFORE:
            if base + "|jour" not in sent:
                trajet = f" Trajet ≈ {entry['trajetMin']} min depuis Bondy." if entry.get("trajetMin") else ""
                out.append((base + "|jour", Rappel("iv", "briefcase", f"Entretien à {heure(when)} chez {who}",
                                                   f"{poste}{' · ' + lieu if lieu else ''}.{trajet} Pars à l'heure, tu vas assurer 💪",
                                                   urgent=True)))
        elif when.date() - now.date() == timedelta(days=1) and now.hour >= IV_EVE_HOUR:
            if base + "|veille" not in sent and base + "|jour" not in sent:
                out.append((base + "|veille", Rappel("iv", "calendar", f"Entretien demain à {heure(when)}",
                                                     f"{who} · {poste}{' · ' + lieu if lieu else ''}. Relis l'annonce ce soir "
                                                     "et prépare tes questions.")))
    return out


def week_key(day):
    year, week, _ = day.isocalendar()
    return f"{year}-W{week:02d}"


def week_summary(entries, now):
    """Bilan de la semaine (lundi à dimanche) : candidatures, meilleur jour, entretiens et refus de la semaine."""
    monday = now.date() - timedelta(days=now.weekday())
    days = [(monday + timedelta(days=k)).isoformat() for k in range(7)]
    before = [(monday - timedelta(days=7 - k)).isoformat() for k in range(7)]
    values = list((entries or {}).values())
    per_day = [sum(1 for e in values if e.get("appliedDate") == d) for d in days]
    total, previous = sum(per_day), sum(1 for e in values if e.get("appliedDate") in before)
    start = datetime.combine(monday, datetime.min.time(), now.tzinfo).timestamp() * 1000
    moved = [e for e in values if (e.get("trackedAt") or 0) >= start]
    talks = sorted({e.get("company") or "?" for e in moved if e.get("status") == "Entretien"})
    refus = sum(1 for e in moved if e.get("status") == "Refus")
    best = max(range(7), key=lambda k: per_day[k])
    lines = [f"{total} candidature{'s' if total > 1 else ''} cette semaine, soit {round(total / 7)} par jour"
             + (f" (contre {previous} la semaine d'avant)." if previous else ".")]
    if per_day[best]:
        lines.append(f"Meilleur jour : {JOURS[best]} ({per_day[best]}).")
    if talks:
        lines.append(f"Entretien{'s' if len(talks) > 1 else ''} : {', '.join(talks)} 💼")
    if refus:
        lines.append(f"{refus} refus : ça fait partie du jeu, on continue.")
    streak = day_streak(entries, now.date().isoformat())
    if streak >= 2:
        lines.append(f"Série : {streak} jours d'affilée 🔥")
    return Rappel("week", "bar_chart", "Bilan de ta semaine", " ".join(lines))


def gist_json(gist, name):
    """Contenu JSON d'un fichier du gist, lu en entier même s'il est tronqué."""
    file = (gist.get("files") or {}).get(name)
    if not file:
        return {}
    text = file.get("content", "")
    if file.get("truncated"):
        with urlopen(Request(file["raw_url"], headers={"User-Agent": mail.UA}), timeout=35) as response:
            text = response.read().decode("utf-8")
    return json.loads(text or "{}")


def main():
    if not os.environ.get("ZCRT_GIST_TOKEN", "").strip():
        print("Rappels ignorés : ZCRT_GIST_TOKEN n'est pas configuré.")
        return
    gist_id = mail.find_gist()
    gist = mail.gist_call("/gists/" + gist_id)
    now = paris_now()
    today = now.strftime("%Y-%m-%d")
    before = gist_json(gist, RAPPELS_FILE)
    state = new_day(before, today)
    entries = gist_json(gist, mail.SYNC_FILE).get("entries") or {}
    sent = sent_today(entries, today)
    envoyes = 0
    for rappel in plan(sent, now, state, day_streak(entries, today)):
        if not mail.send_ntfy(rappel.title, rappel.message, urgent=rappel.urgent, tags=(rappel.tag,)):
            continue  # non envoyé : repris au passage suivant
        envoyes += 1
        if rappel.key in ("nudge", "invite"):
            state["last_nudge"] = now.timestamp()  # l'invitation compte comme rappel de la demi-heure
        if rappel.key != "nudge":
            for name in (["session1", "done"] if rappel.key == "done" else [rappel.key]):
                if name not in state["done"]:
                    state["done"].append(name)
    # Entretiens et bilan du dimanche : clés gardées d'un jour à l'autre (new_day ne les garde pas).
    iv_sent = dict(before.get("iv") or {})
    for key, rappel in interview_rappels(entries, now, iv_sent):
        if mail.send_ntfy(rappel.title, rappel.message, urgent=rappel.urgent, tags=(rappel.tag,)):
            iv_sent[key] = now.timestamp()
            envoyes += 1
    # Clés de plus de 30 jours retirées : le fichier ne grossit pas.
    state["iv"] = {k: t for k, t in iv_sent.items() if now.timestamp() - t < 30 * 86400}
    state["week"] = before.get("week")
    if now.weekday() == 6 and now.hour >= WEEK_HOUR and state["week"] != week_key(now.date()):
        bilan = week_summary(entries, now)
        if mail.send_ntfy(bilan.title, bilan.message, tags=(bilan.tag,)):
            state["week"] = week_key(now.date())
            envoyes += 1
    if not state["iv"]:
        del state["iv"]
    if not state["week"]:
        del state["week"]
    print(f"{sent} candidatures aujourd'hui (Paris), {envoyes} notification(s) envoyée(s).")
    if state != before:
        mail.gist_call("/gists/" + gist_id,
                       {"files": {RAPPELS_FILE: {"content": json.dumps(state, ensure_ascii=False)}}})


if __name__ == "__main__":
    main()
