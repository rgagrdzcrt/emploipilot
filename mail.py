#!/usr/bin/env python3
"""
ZCRT — outils partagés : Gmail (lecture des alertes d'offres), gist de synchronisation et ntfy.

- alertes.py lit les e-mails d'alerte (HelloWork, Meteojob, Indeed, LinkedIn) pour la collecte des offres.
- rappels.py retrouve le gist (find_gist), le lit et l'écrit (gist_call) et envoie les notifications (send_ntfy).

Le tri des e-mails (libellés, statuts, onglet Mails) n'existe plus.
"""
import os
import re
import json
import time
from urllib.request import Request, urlopen
from urllib.parse import urlencode, quote
from urllib.error import HTTPError, URLError

UA = "EmploiPilot/0.3 (personal job-search tool)"
GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me"
TOKEN_URL = "https://oauth2.googleapis.com/token"
SYNC_FILE = "zcrt-suivi.json"
MAX_MESSAGES = 500
# Attentes (secondes) quand Gmail refuse pour quota par minute : la dernière couvre une minute pleine.
RATE_WAITS = (20, 40, 65, 65, 65)


def http_json(request, timeout=35):
    with urlopen(request, timeout=timeout) as response:
        raw = response.read()
        return json.loads(raw.decode("utf-8")) if raw else {}


class ApiError(Exception):
    """Refus d'une API, avec l'étape et la raison donnée par le service (jamais le contenu d'un e-mail)."""

    def __init__(self, step, exc):
        self.code = exc.code
        reason = ""
        try:
            err = json.loads(exc.read().decode("utf-8"))
            err = err.get("error", err) if isinstance(err, dict) else err
            if isinstance(err, dict):
                reason = err.get("message", "")
                details = err.get("errors") or []
                if details and details[0].get("reason"):
                    reason += f" [{details[0]['reason']}]"
            else:
                reason = str(err)
        except Exception:
            pass
        super().__init__(f"{step} : HTTP {exc.code}" + (f" – {reason[:200]}" if reason else ""))


def api_json(request, step):
    try:
        return http_json(request)
    except HTTPError as exc:
        raise ApiError(step, exc) from None


def google_access_token():
    client_id = os.environ.get("GMAIL_CLIENT_ID", "").strip()
    client_secret = os.environ.get("GMAIL_CLIENT_SECRET", "").strip()
    refresh_token = os.environ.get("GMAIL_REFRESH_TOKEN", "").strip()
    if not (client_id and client_secret and refresh_token):
        return None
    request = Request(
        TOKEN_URL,
        data=urlencode({
            "client_id": client_id, "client_secret": client_secret,
            "refresh_token": refresh_token, "grant_type": "refresh_token",
        }).encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA},
        method="POST",
    )
    try:
        token = http_json(request).get("access_token")
    except HTTPError as exc:
        reason = ""
        try:
            reason = json.loads(exc.read().decode("utf-8")).get("error", "")
        except Exception:
            pass
        hint = (" → jeton révoqué ou expiré : régénère GMAIL_REFRESH_TOKEN avec gmail_token.py"
                " (et passe l'application Google en « Production » pour qu'il n'expire plus après 7 jours)."
                if reason == "invalid_grant" else "")
        raise SystemExit(f"Gmail : renouvellement OAuth refusé (HTTP {exc.code} {reason}){hint}")
    if not token:
        raise SystemExit("Gmail : réponse OAuth sans jeton d'accès.")
    return token


class Gmail:
    def __init__(self, token):
        self.token = token

    def call(self, path, body=None, method=None):
        method = method or ("POST" if body is not None else "GET")
        step = "Gmail " + method + " " + re.sub(r"/[0-9a-f]{10,}", "/…", path.split("?")[0])
        for attempt in range(len(RATE_WAITS) + 1):
            request = Request(
                GMAIL + path,
                data=json.dumps(body).encode("utf-8") if body is not None else None,
                headers={
                    "Authorization": "Bearer " + self.token, "User-Agent": UA,
                    **({"Content-Type": "application/json"} if body is not None else {}),
                },
                method=method,
            )
            try:
                return api_json(request, step)
            except ApiError as exc:
                # Gmail signale ses limites de débit (quota par minute) par un 429
                # ou un 403 « rateLimitExceeded » : on attend que la minute passe.
                if attempt == len(RATE_WAITS) or not (exc.code == 429 or "ateLimit" in str(exc)):
                    raise
                if attempt == 0:
                    print("Limite Gmail par minute atteinte : pause avant de continuer…")
                time.sleep(RATE_WAITS[attempt])

    def message_ids(self, query=None, label_id=None):
        ids, page = [], None
        while len(ids) < MAX_MESSAGES:
            params = {"maxResults": 100, **({"q": query} if query else {}),
                      **({"labelIds": label_id} if label_id else {}), **({"pageToken": page} if page else {})}
            data = self.call("/messages?" + urlencode(params))
            ids.extend(m["id"] for m in data.get("messages", []))
            page = data.get("nextPageToken")
            if not page:
                break
        return ids[:MAX_MESSAGES]

    def message(self, message_id):
        return self.call(f"/messages/{quote(message_id)}?format=full")


def gist_call(path, body=None):
    token = os.environ.get("ZCRT_GIST_TOKEN", "").strip()
    request = Request(
        "https://api.github.com" + path,
        data=json.dumps(body).encode("utf-8") if body is not None else None,
        headers={
            "Accept": "application/vnd.github+json", "Authorization": "Bearer " + token, "User-Agent": UA,
            **({"Content-Type": "application/json"} if body is not None else {}),
        },
        method="PATCH" if body is not None else "GET",
    )
    return api_json(request, "Gist " + ("PATCH" if body is not None else "GET") + " " + path.split("?")[0].split("/")[1])


def find_gist():
    known = os.environ.get("ZCRT_GIST_ID", "").strip()
    if known:
        return known
    for page in range(1, 6):
        found = gist_call(f"/gists?per_page=100&page={page}")
        for gist in found:
            if SYNC_FILE in (gist.get("files") or {}):
                return gist["id"]
        if len(found) < 100:
            break
    raise SystemExit(f"Gist de synchronisation introuvable ({SYNC_FILE}) : active d'abord la synchro sur le site.")


def send_ntfy(title, message, urgent=False, tags=("envelope",)):
    """Envoie une notification ntfy. Renvoie True si elle est partie, False si non configurée ou en erreur."""
    topic = os.environ.get("NTFY_TOPIC", "").strip()
    if not topic:
        return False
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    owner, _, name = repo.partition("/")
    payload = {
        "topic": topic,
        "title": title,
        "message": message,
        "tags": list(tags),
        "priority": 4 if urgent else 3,
    }
    if owner and name:
        payload["click"] = f"https://{owner}.github.io/{name}/"
    request = Request(
        "https://ntfy.sh/",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": UA},
        method="POST",
    )
    try:
        with urlopen(request, timeout=20):
            pass
        print("Alerte envoyée.")
        return True
    except (HTTPError, URLError, TimeoutError) as exc:
        print(f"Alerte non envoyée ({type(exc).__name__}).")
        return False
