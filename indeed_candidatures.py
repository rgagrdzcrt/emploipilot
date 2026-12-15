#!/usr/bin/env python3
"""
ZCRT — candidatures envoyées sur Indeed, retrouvées dans les e-mails de confirmation.

Quand Ryan postule directement sur Indeed (sans passer par le site), Indeed envoie un e-mail
« Candidatures via Indeed… » qui confirme l'envoi. Ce script lit ces e-mails dans Gmail (lecture
seule, mêmes secrets que alertes.py), retrouve l'offre correspondante et la passe en « Candidature
envoyée » dans le gist de synchronisation (zcrt-suivi.json), avec la date de l'e-mail : elle apparaît
alors dans « Suivi des candidatures » et compte dans l'objectif du jour et les rappels.

- Offre déjà connue (même identifiant Indeed « jk » dans offres.json, sinon même poste et même
  entreprise) : seul son statut change, sous son identifiant.
- Offre inconnue : une offre manuelle « indeed_<jk> » est créée (poste, entreprise, adresse publique).
- Une offre déjà suivie (statut posé à la main, date de candidature) n'est jamais modifiée.
- Le dépôt est public : rien n'est écrit dans le dépôt ; seul le gist secret est modifié.
- Pour vérifier la lecture du format, les deux premiers e-mails lus sont copiés, nettoyés, dans le
  gist (zcrt-indeed-echantillons.json).

Lancer : python indeed_candidatures.py [jours] [--dry-run]    |    essai local : python indeed_candidatures.py message.json
"""
import html
import json
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import alertes

SAMPLE_FILE = "zcrt-indeed-echantillons.json"
DAYS = 30
STATUS = "Candidature envoyée"
# Le gist garde un état par offre ; ces statuts montrent que Ryan suit déjà l'offre : on n'y touche pas.
TRACKED = {"Candidature envoyée", "À relancer", "Entretien", "Refus"}

QUERY = ('from:indeed.com (subject:candidature OR subject:candidatures OR subject:"Indeed Apply" '
         'OR subject:application) -subject:(finalisez OR finaliser OR consulté OR consultée OR viewed)')
# Un e-mail Indeed n'est une confirmation que s'il dit que la candidature est partie.
SENT_RE = re.compile(r"(?:candidature|application)[^.\n]{0,60}(?:envoy|transmis|sent|submitted)"
                     r"|(?:envoy|transmis|sent|submitted)[^.\n]{0,60}(?:candidature|application)"
                     r"|candidatures? via indeed|indeed apply", re.I)
NOT_SENT_RE = re.compile(r"finalis|n'a pas (?:été )?(?:envoy|retenu)|non retenu|consult[ée]e?\b|viewed|"
                         r"mise? à jour|rappel|incomplète", re.I)


def norm(text):
    text = re.sub(r"[^a-z0-9]+", " ", html.unescape(text or "").lower().replace("é", "e").replace("è", "e")
                  .replace("ê", "e").replace("à", "a").replace("ô", "o").replace("î", "i").replace("ç", "c"))
    return re.sub(r"\b(h f|f h|h|f|m f)\b", " ", text).strip()


def _header(msg, name):
    for h in (msg.get("payload") or {}).get("headers") or []:
        if h.get("name", "").lower() == name:
            return h.get("value", "")
    return ""


def parse_application(subject, parts):
    """Candidature lue dans un e-mail de confirmation Indeed, ou None. Renvoie jk, titre, entreprise, lieu."""
    markup, text = parts.get("text/html", ""), parts.get("text/plain", "")
    body = " ".join(alertes._lines(markup)) if markup else html.unescape(text)
    if not SENT_RE.search(subject + " " + body[:1500]) or NOT_SENT_RE.search(subject):
        return None
    found = None
    for m in re.finditer(r"<a\b[^>]*?href\s*=\s*[\"']([^\"']+)[\"'][^>]*>(.*?)</a\s*>", markup, re.I | re.S):
        key = alertes.job_key(m.group(1))
        if key and key[0] == "Indeed":
            title = " ".join(alertes._lines(m.group(2)))
            if not found or (not found["title"] and title and not alertes.GENERIC_RE.match(title)):
                found = {"jk": key[1], "url": key[2], "title": "" if alertes.GENERIC_RE.match(title) else title[:120]}
    if not found:
        for url in re.findall(r"https?://\S+", text or ""):
            key = alertes.job_key(url)
            if key and key[0] == "Indeed":
                found = {"jk": key[1], "url": key[2], "title": ""}
                break
    title, company = found["title"] if found else "", ""
    # Objet : « Candidature envoyée : Poste chez Entreprise », « Candidatures via Indeed : Poste - Entreprise ».
    tail = re.split(r"\s*[:：]\s*", subject, maxsplit=1)[-1] if re.search(r"[:：]", subject) else ""
    pair = re.match(r"^(.+?)\s+(?:chez|at|à|-|–|@)\s+(.+)$", tail)
    if pair:
        title, company = title or pair.group(1).strip(), pair.group(2).strip()
    elif tail and not title:
        title = tail.strip()
    if not company:
        m = re.search(r"(?:envoyée?s? à|sent to|transmise à)\s+(.{2,80}?)(?:[.!\n]|\s{2}|$)", body, re.I)
        company = m.group(1).strip() if m else ""
    if not (found or title):
        return None
    return {"jk": found["jk"] if found else "", "url": found["url"] if found else "",
            "title": title, "company": company, "location": ""}


def match_offer(application, offers):
    """Offre de offres.json (id) qui correspond à la candidature : même jk Indeed, sinon même poste et entreprise."""
    jk = application["jk"]
    if jk:
        for o in offers:
            if jk in (o.get("url") or "") or any(jk in (u or "") for u in o.get("urls") or []):
                return o
    title, company = norm(application["title"]), norm(application["company"])
    if title and company:
        for o in offers:
            if norm(o.get("title")) == title and norm(o.get("company")) == company:
                return o
    return None


def apply_to_state(state, applications, offers, now_ms=None):
    """Passe les candidatures en « Candidature envoyée » dans l'état du gist. Renvoie (nouvelles, déjà suivies)."""
    entries = state.setdefault("entries", {})
    now_ms = now_ms or int(time.time() * 1000)
    added, known = [], []
    for app in applications:
        offer = match_offer(app, offers)
        oid = offer["id"] if offer else "indeed_" + (app["jk"] or norm(app["title"] + " " + app["company"]).replace(" ", "_")[:60])
        old = entries.get(oid) or {}
        if old.get("appliedDate") or old.get("status") in TRACKED:
            known.append(oid)
            continue
        if offer:
            entry = {**old, "id": oid, "url": offer.get("url") or app["url"]}
        else:
            entry = {**old, "id": oid, "title": app["title"] or "Offre Indeed", "company": app["company"],
                     "location": app["location"], "contract": "", "category": "stock", "date": app["date"],
                     "url": app["url"], "notes": "Candidature envoyée sur Indeed (retrouvée dans l'e-mail de confirmation).",
                     "created": app["appliedDate"]}
        entry.update(status=STATUS, appliedDate=app["appliedDate"], trackedAt=now_ms, via="Indeed")
        entries[oid] = entry
        added.append((oid, entry.get("title") or offer.get("title"), entry.get("company") or offer.get("company")))
    if added:
        state["updatedAt"] = now_ms
    return added, known


def fetch_applications(days=DAYS):
    import mail
    token = mail.google_access_token()
    if not token:
        print("Candidatures Indeed ignorées : secrets Gmail absents.")
        return [], []
    gmail = mail.Gmail(token)
    apps, samples = [], []
    for message_id in gmail.message_ids(query=f"{QUERY} newer_than:{days}d")[:200]:
        msg = gmail.message(message_id)
        parts = alertes._parts(msg.get("payload", {}))
        subject = _header(msg, "subject")
        received = datetime.fromtimestamp(int(msg.get("internalDate", 0)) / 1000, timezone.utc)
        app = parse_application(subject, parts)
        if len(samples) < 2:
            samples.append(alertes.sample_of("Indeed (candidature)", subject, received.isoformat(), parts,
                                             [{**app, "contract": ""}] if app else []))
        if app:
            app.update(date=received.isoformat(), appliedDate=received.astimezone(ZoneInfo("Europe/Paris")).strftime("%Y-%m-%d"))
            apps.append(app)
    # Une même offre peut avoir plusieurs e-mails : on garde le plus ancien (date d'envoi).
    unique = {}
    for app in sorted(apps, key=lambda a: a["date"]):
        unique.setdefault(app["jk"] or norm(app["title"] + app["company"]), app)
    return list(unique.values()), samples


def main(argv):
    import mail
    dry = "--dry-run" in argv
    nums = [a for a in argv if a.isdigit()]
    apps, samples = fetch_applications(int(nums[0]) if nums else DAYS)
    print(f"Candidatures Indeed : {len(apps)} e-mail(s) de confirmation lu(s).")
    if not apps:
        if samples and not dry:
            _save_sample(samples)
        return
    offers = json.loads((Path(__file__).parent / "offres.json").read_text(encoding="utf-8"))
    gist_id = mail.find_gist()
    gist = mail.gist_call("/gists/" + gist_id)
    file = (gist.get("files") or {}).get(mail.SYNC_FILE) or {}
    content = file.get("content")
    if file.get("truncated") or content is None:
        raise SystemExit("Gist de suivi tronqué ou illisible : aucune modification.")
    state = json.loads(content)
    added, known = apply_to_state(state, apps, offers)
    for oid, title, company in added:
        print(f"  + {oid} : {title} — {company}")
    print(f"Candidatures Indeed : {len(added)} ajoutée(s), {len(known)} déjà suivie(s).")
    if added and not dry:
        mail.gist_call("/gists/" + gist_id, {"files": {mail.SYNC_FILE: {"content": json.dumps(state, ensure_ascii=False)}}})
    if not dry:
        _save_sample(samples)


def _save_sample(samples):
    import os
    import mail
    if samples and os.environ.get("ZCRT_GIST_TOKEN", "").strip():
        mail.gist_call("/gists/" + mail.find_gist(), {"files": {SAMPLE_FILE: {"content": json.dumps(
            {"ecrit": datetime.now(timezone.utc).isoformat(), "echantillons": samples}, ensure_ascii=False, indent=1)}}})


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0].endswith(".json"):
        data = json.load(open(args[0], encoding="utf-8"))
        print(json.dumps(parse_application(data.get("subject", ""), {"text/html": data.get("htmlBody", ""),
                                                                      "text/plain": data.get("plaintextBody", "")}),
                         ensure_ascii=False, indent=1))
    else:
        main(args)
