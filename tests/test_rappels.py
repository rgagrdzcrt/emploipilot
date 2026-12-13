"""Tests des rappels de session et des paliers (rappels.py) : logique pure et passage complet, sans réseau.

Lancer : python -m unittest discover -s tests -p "test_rappels.py"
"""
import contextlib
import io
import json
import os
import pathlib
import sys
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import rappels  # noqa: E402

HEURE_DE_PARIS = timezone(timedelta(hours=1))  # décembre


def at(hour, minute=0):
    return datetime(2026, 12, 12, hour, minute, tzinfo=HEURE_DE_PARIS)


def day(done=(), last_nudge=None):
    return {"date": "2026-12-12", "done": list(done), "last_nudge": last_nudge}


def keys(items):
    return [item[0] for item in items]


class Logique(unittest.TestCase):
    def test_compte_seulement_les_envois_du_jour(self):
        entries = {"a": {"appliedDate": "2026-12-12"}, "b": {"appliedDate": "2026-12-11"}, "c": {}}
        self.assertEqual(rappels.sent_today(entries, "2026-12-12"), 1)
        self.assertEqual(rappels.sent_today(None, "2026-12-12"), 0)

    def test_rien_avant_9h(self):
        self.assertEqual(rappels.plan(0, at(8, 30), day()), [])

    def test_invitation_du_matin_puis_rappel_a_l_heure_suivante(self):
        items = rappels.plan(0, at(9, 7), day())
        self.assertEqual(keys(items), ["invite"])
        self.assertEqual(items[0][1], "Aujourd'hui : 2 sessions de 25")
        self.assertIn("Lance la première", items[0][2])
        apres = day(done=["invite"], last_nudge=at(9, 7).timestamp())
        self.assertEqual(rappels.plan(0, at(9, 37), apres), [])
        self.assertIn("c'est l'heure", rappels.plan(0, at(10, 10), apres)[0][1])

    def test_invitation_donne_la_progression(self):
        items = rappels.plan(10, at(9, 7), day())
        self.assertEqual(keys(items), ["invite"])
        self.assertIn("Tu es déjà à 10", items[0][2])
        self.assertIn("Encore 15", items[0][2])

    def test_un_rappel_par_heure(self):
        premier = at(9, 7).timestamp()
        self.assertEqual(rappels.plan(3, at(9, 37), day(done=["invite"], last_nudge=premier)), [])
        self.assertEqual(keys(rappels.plan(3, at(10, 10), day(done=["invite"], last_nudge=premier))), ["nudge"])

    def test_rappel_chaque_heure_meme_si_le_workflow_demarre_plus_tot(self):
        # Rappel envoyé à 9 h 07 min 40 s, passage suivant à 10 h 07 min 10 s : moins de 60 min, mais nouvelle heure.
        premier = at(9, 7).timestamp() + 40
        suivant = at(10, 7) + timedelta(seconds=10)
        self.assertEqual(keys(rappels.plan(3, suivant, day(done=["invite"], last_nudge=premier))), ["nudge"])

    def test_pas_deux_rappels_a_30_minutes(self):
        # Le passage de 9 h 07 a sauté : rappel à 9 h 37, rien à 10 h 07, le suivant à 10 h 37.
        rappel = at(9, 37).timestamp()
        self.assertEqual(rappels.plan(3, at(10, 7), day(done=["invite"], last_nudge=rappel)), [])
        self.assertEqual(keys(rappels.plan(3, at(10, 37), day(done=["invite"], last_nudge=rappel))), ["nudge"])

    def test_fin_de_session_1_annoncee_une_fois(self):
        items = rappels.plan(25, at(14), day())
        self.assertEqual(keys(items), ["session1"])
        self.assertIn("encore 25", items[0][2])
        self.assertEqual(keys(rappels.plan(26, at(14, 30), day(done=["session1"]))), ["nudge"])

    def test_journee_bouclee_annoncee_une_fois(self):
        self.assertEqual(keys(rappels.plan(50, at(18), day(done=["session1"]))), ["done"])
        self.assertEqual(rappels.plan(55, at(19), day(done=["session1", "done"])), [])

    def test_pas_de_rappel_la_nuit_mais_fin_de_session_oui(self):
        self.assertEqual(rappels.plan(10, at(22), day()), [])
        self.assertEqual(keys(rappels.plan(30, at(23), day())), ["session1"])

    def test_nouveau_jour_repart_de_zero(self):
        veille = {"date": "2026-12-11", "done": ["session1", "done"], "last_nudge": 1.0, "milestone": 25}
        self.assertEqual(rappels.new_day(veille, "2026-12-12"),
                         {"date": "2026-12-12", "done": [], "last_nudge": None, "milestone": 25})
        meme_jour = {"date": "2026-12-12", "done": ["session1"], "last_nudge": 5, "milestone": 25}
        self.assertEqual(rappels.new_day(meme_jour, "2026-12-12"), meme_jour)

    def test_paliers_comptent_le_total_et_s_annoncent_une_fois(self):
        entries = {"a": {"status": "Candidature envoyée"}, "b": {"status": "Entretien"},
                   "c": {"status": "Archivée", "archivedFrom": "Refus"}, "d": {"status": "À postuler"},
                   "e": {"status": "Archivée", "archivedFrom": "À postuler"}}
        self.assertEqual(rappels.sent_count(entries), 3)
        self.assertEqual(rappels.milestone_step(40, None), (None, 25))
        self.assertEqual(rappels.milestone_step(3, None), (None, 0))
        self.assertEqual(rappels.milestone_step(10, 0), (10, 10))
        self.assertEqual(rappels.milestone_step(12, 10), (None, 10))
        self.assertEqual(rappels.milestone_step(27, 10), (25, 25))
        self.assertEqual(rappels.milestone_step(27, 25), (None, 25))
        self.assertEqual(rappels.milestone_step(60, 0), (50, 50))
        self.assertEqual(rappels.milestone_step(20, 25), (None, 25))

    def test_ntfy_sans_topic_ne_plante_pas(self):
        with mock.patch.dict(os.environ, {"NTFY_TOPIC": ""}):
            self.assertFalse(rappels.mail.send_ntfy("titre", "message"))


class Passage(unittest.TestCase):
    """Un passage complet de main(), gist et ntfy simulés."""

    def passage(self, entries, stored, now):
        files = {rappels.mail.SYNC_FILE: {"content": json.dumps({"entries": entries})}}
        if stored is not None:
            files[rappels.RAPPELS_FILE] = {"content": json.dumps(stored)}
        envoyes, ecritures = [], []

        def gist_call(path, body=None):
            if body is None:
                return {"files": files}
            ecritures.append(body["files"][rappels.RAPPELS_FILE]["content"])
            return {}

        def ntfy(title, message, **kwargs):
            envoyes.append(title)
            return True

        with contextlib.redirect_stdout(io.StringIO()), \
                mock.patch.dict(os.environ, {"ZCRT_GIST_TOKEN": "jeton-de-test"}), \
                mock.patch.object(rappels.mail, "find_gist", return_value="gist"), \
                mock.patch.object(rappels.mail, "gist_call", side_effect=gist_call), \
                mock.patch.object(rappels.mail, "send_ntfy", side_effect=ntfy), \
                mock.patch.object(rappels, "paris_now", return_value=now):
            rappels.main()
        return envoyes, ecritures

    def test_fin_de_session_puis_rappel_puis_silence(self):
        entries = {str(i): {"appliedDate": "2026-12-12"} for i in range(25)}
        envoyes, ecritures = self.passage(entries, None, at(14))
        self.assertEqual(envoyes, ["Session 1 terminée"])
        etat = json.loads(ecritures[0])
        self.assertEqual(etat["done"], ["session1"])

        envoyes, ecritures = self.passage(entries, etat, at(14, 40))
        self.assertEqual(envoyes, ["Session 2 : 25/50"])
        etat = json.loads(ecritures[0])

        self.assertEqual(self.passage(entries, etat, at(14, 50)), ([], []))

    def test_palier_annonce_une_fois(self):
        entries = {str(i): {"status": "Candidature envoyée", "appliedDate": "2026-12-11"} for i in range(10)}
        envoyes, ecritures = self.passage(entries, {"milestone": 0}, at(8))
        self.assertEqual(envoyes, ["ZCRT : palier de 10 candidatures"])
        etat = json.loads(ecritures[0])
        self.assertEqual(etat["milestone"], 10)
        self.assertEqual(self.passage(entries, etat, at(8, 30)), ([], []))

    def test_invitation_du_matin_une_seule_fois(self):
        envoyes, ecritures = self.passage({}, None, at(9, 7))
        self.assertEqual(envoyes, ["Aujourd'hui : 2 sessions de 25"])
        etat = json.loads(ecritures[0])
        self.assertEqual(etat["done"], ["invite"])
        self.assertEqual(self.passage({}, etat, at(9, 37)), ([], []))
        envoyes, _ = self.passage({}, etat, at(10, 10))
        self.assertEqual(envoyes, ["Session 1 : c'est l'heure"])


if __name__ == "__main__":
    unittest.main()
