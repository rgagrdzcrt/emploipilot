"""ZCRT — rappels de session et paliers, par ntfy.

Lancé toutes les demi-heures (à 7 et 37) par .github/workflows/rappels.yml : planification GitHub, et réveil
externe qui lance le workflow (GitHub saute beaucoup de passages planifiés). Lit les candidatures du gist de synchronisation
(zcrt-suivi.json, mis à jour par le site peu après chaque modification). Envoie :
- une invitation chaque jour, au premier passage après 9 h : « Aujourd'hui : 2 sessions de 25 » ;
- deux sessions de 25 candidatures par jour, à l'heure de Paris : un rappel par heure entre 9 h et 21 h tant que
  la journée n'est pas bouclée, un message à la fin de la session 1 (25) et à la fin de la journée (50) ;
- un message à chaque palier de candidatures envoyées au total (MILESTONES), une seule fois. Au premier passage,
  le palier déjà atteint est noté sans rien envoyer.
Ce qui a déjà été envoyé est gardé dans zcrt-rappels.json, dans le même gist.

SESSION_GOAL et SESSIONS reprennent le réglage du site (pilot.js : objectif d'une session, GOAL_SESSIONS).
Si l'objectif d'une session change dans « Mes infos », le site change mais ce script garde 25 : à aligner à la main.

Lancer : python rappels.py   |   tests : python -m unittest discover -s tests -p "test_rappels.py"
"""
import json
import os
from datetime import datetime
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

import mail

RAPPELS_FILE = "zcrt-rappels.json"
PARIS = "Europe/Paris"
SESSION_GOAL = 25     # candidatures par session
SESSIONS = 2          # sessions par jour
DAY_GOAL = SESSION_GOAL * SESSIONS
HOURS = range(9, 22)  # rappels entre 9 h et 21 h 59, heure de Paris
NUDGE_GAP = 45 * 60   # secondes minimum entre deux rappels
# Candidatures comptées dans les paliers : envoyée, relancée, en entretien ou refusée.
APPLIED_STATUSES = {"Candidature envoyée", "À relancer", "Entretien", "Refus"}
# Paliers de candidatures envoyées au total : une notification à chacun, une seule fois.
MILESTONES = (10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000)


def paris_now():
    return datetime.now(ZoneInfo(PARIS))


def sent_today(entries, today):
    """Candidatures dont la date d'envoi (appliedDate, comme sur le site) est aujourd'hui."""
    return sum(1 for entry in (entries or {}).values() if entry.get("appliedDate") == today)


def sent_count(entries):
    """Candidatures réellement envoyées, toutes dates confondues. Une candidature archivée compte selon son
    statut d'origine (archivedFrom), et non comme « Archivée »."""
    total = 0
    for entry in entries.values():
        status = entry.get("archivedFrom") if entry.get("status") == "Archivée" else entry.get("status")
        if status in APPLIED_STATUSES:
            total += 1
    return total


def milestone_step(total, recorded):
    """Renvoie (palier à annoncer ou None, palier à garder en mémoire).

    Premier passage (recorded None) : on se cale sur le palier déjà atteint sans rien annoncer, pour qu'un
    historique ancien ne déclenche pas une cascade de notifications. Si plusieurs paliers sont franchis d'un
    coup, seul le plus haut est annoncé. Une baisse du compte (candidature supprimée) n'annonce rien."""
    reached = max((p for p in MILESTONES if p <= total), default=0)
    if recorded is None:
        return None, reached
    if reached > recorded:
        return reached, reached
    return None, recorded


def new_day(state, today):
    """État du jour : repart de zéro quand la date a changé. Le palier gardé en mémoire ne change pas."""
    milestone = state.get("milestone")
    if state.get("date") == today:
        return {"date": today, "done": list(state.get("done") or []), "last_nudge": state.get("last_nudge"),
                "milestone": milestone}
    return {"date": today, "done": [], "last_nudge": None, "milestone": milestone}


def nudge_due(now, last):
    """Un rappel par heure : au premier passage de chaque heure, si le précédent date d'au moins 45 min.

    Un écart strict de 60 min ne marchait pas : le passage de 10 h 07 min 10 s suivait de 59 min 30 s un rappel
    envoyé à 9 h 07 min 40 s (démarrage du workflow plus ou moins long) et ne rappelait pas, d'où un rappel
    toutes les 1 h 30. Le minimum de 45 min évite deux rappels à 30 min d'écart quand un passage a sauté."""
    if last is None:
        return True
    before = datetime.fromtimestamp(last, now.tzinfo)
    other_hour = (before.date(), before.hour) != (now.date(), now.hour)
    return other_hour and now.timestamp() - last >= NUDGE_GAP


def nudge_text(sent):
    if sent == 0:
        return "Session 1 : c'est l'heure", f"Objectif : {SESSION_GOAL} candidatures. Lance ta session."
    if sent < SESSION_GOAL:
        return f"Session 1 : {sent}/{SESSION_GOAL}", f"Encore {SESSION_GOAL - sent} pour finir la session 1."
    return f"Session 2 : {sent}/{DAY_GOAL}", f"Encore {DAY_GOAL - sent} pour boucler la journée."


def invite_text(sent):
    """Invitation du matin : les deux sessions de la journée, avec la progression si on a déjà commencé."""
    titre = "Aujourd'hui : 2 sessions de 25"
    if sent == 0:
        return titre, f"Session 1 : {SESSION_GOAL} candidatures, puis session 2 : {SESSION_GOAL} de plus. Lance la première."
    return titre, (f"Tu es déjà à {sent}. Encore {SESSION_GOAL - sent} pour la session 1, "
                   f"puis {SESSION_GOAL} pour la session 2.")


def plan(sent, now, state):
    """Rappels à envoyer maintenant, sous la forme (clé, titre, message) : au plus un par passage.

    sent : candidatures envoyées aujourd'hui ; now : heure de Paris ; state : voir new_day.
    """
    done, last = state["done"], state["last_nudge"]
    if sent >= DAY_GOAL:
        if "done" in done:
            return []
        return [("done", "Journée bouclée",
                 f"{sent} candidatures aujourd'hui : les {SESSIONS} sessions sont faites. Bravo.")]
    if sent >= SESSION_GOAL and "session1" not in done:
        return [("session1", "Session 1 terminée",
                 f"{sent} candidatures aujourd'hui. Session 2 : encore {DAY_GOAL - sent} pour boucler la journée.")]
    if "invite" not in done and sent < SESSION_GOAL and now.hour in HOURS:
        return [("invite", *invite_text(sent))]
    if now.hour in HOURS and nudge_due(now, last):
        return [("nudge", *nudge_text(sent))]
    return []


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
    for key, title, message in plan(sent, now, state):
        if not mail.send_ntfy(title, message, tags=("bell",) if key in ("nudge", "invite") else ("tada",)):
            continue  # non envoyé : repris au passage suivant
        envoyes += 1
        if key in ("nudge", "invite"):
            state["last_nudge"] = now.timestamp()  # l'invitation compte comme rappel de l'heure
        if key != "nudge":
            for name in (["session1", "done"] if key == "done" else [key]):
                if name not in state["done"]:
                    state["done"].append(name)
    total = sent_count(entries)
    palier, milestone = milestone_step(total, state.get("milestone"))
    if palier and mail.send_ntfy(f"ZCRT : palier de {palier} candidatures",
                                 f"Tu as envoyé {total} candidatures au total.", tags=("tada",)):
        envoyes += 1
    elif palier:
        milestone = state.get("milestone")  # non envoyé : repris au passage suivant
    state["milestone"] = milestone
    print(f"{sent} candidatures aujourd'hui (Paris), {envoyes} notification(s) envoyée(s).")
    if state != before:
        mail.gist_call("/gists/" + gist_id,
                       {"files": {RAPPELS_FILE: {"content": json.dumps(state, ensure_ascii=False)}}})


if __name__ == "__main__":
    main()
