"""Tests des rappels de session (rappels.py) : logique pure et passage complet, sans réseau.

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


def at(hour, minute=0, second=0):
    return datetime(2026, 12, 12, hour, minute, second, tzinfo=HEURE_DE_PARIS)


def day(done=(), last_nudge=None):
    return {"date": "2026-12-12", "done": list(done), "last_nudge": last_nudge}


def keys(items):
    return [item.key for item in items]


def titles(templates, sent=0):
    return {rappels.fill(t[1], sent) for t in templates}


class Logique(unittest.TestCase):
    def test_compte_seulement_les_envois_du_jour(self):
        entries = {"a": {"appliedDate": "2026-12-12"}, "b": {"appliedDate": "2026-12-11"}, "c": {}}
        self.assertEqual(rappels.sent_today(entries, "2026-12-12"), 1)
        self.assertEqual(rappels.sent_today(None, "2026-12-12"), 0)

    def test_serie_de_jours_comme_sur_le_site(self):
        entries = {"a": {"appliedDate": "2026-12-09"}, "b": {"appliedDate": "2026-12-10"},
                   "c": {"appliedDate": "2026-12-11"}, "d": {"appliedDate": "2026-12-07"}}
        self.assertEqual(rappels.day_streak(entries, "2026-12-12"), 3)  # tient encore aujourd'hui
        entries["e"] = {"appliedDate": "2026-12-12"}
        self.assertEqual(rappels.day_streak(entries, "2026-12-12"), 4)
        self.assertEqual(rappels.day_streak(entries, "2026-12-14"), 0)  # un jour sans : série cassée
        self.assertEqual(rappels.day_streak({}, "2026-12-12"), 0)

    def test_rien_avant_9h(self):
        self.assertEqual(rappels.plan(0, at(8, 30), day()), [])

    def test_invitation_du_matin_puis_rappel_30_min_apres(self):
        items = rappels.plan(0, at(9, 7), day())
        self.assertEqual(keys(items), ["invite"])
        self.assertIn(items[0].title, titles(rappels.INVITES))
        apres = day(done=["invite"], last_nudge=at(9, 7).timestamp())
        self.assertEqual(rappels.plan(0, at(9, 20), apres), [])
        self.assertEqual(keys(rappels.plan(0, at(9, 37), apres)), ["nudge"])

    def test_invitation_donne_la_progression(self):
        items = rappels.plan(10, at(9, 7), day())
        self.assertEqual(keys(items), ["invite"])
        self.assertEqual(items[0].title, "Déjà 10 au compteur")
        self.assertIn("Encore 15", items[0].message)

    def test_rappel_toutes_les_30_minutes_meme_avec_un_demarrage_decale(self):
        premier = at(9, 7, 40).timestamp()
        self.assertEqual(keys(rappels.plan(3, at(9, 37, 10), day(done=["invite"], last_nudge=premier))), ["nudge"])
        # Deux lancements rapprochés (planification GitHub et réveil externe) : un seul rappel.
        self.assertEqual(rappels.plan(3, at(9, 50), day(done=["invite"], last_nudge=at(9, 37).timestamp())), [])

    def test_le_message_suit_l_avancement(self):
        rien = rappels.plan(0, at(10, 7), day(done=["invite"]))[0]
        self.assertIn(rien.title, titles(rappels.NUDGES[("zero", "matin")]))
        s1 = rappels.plan(12, at(14, 7), day(done=["invite"]))[0]
        self.assertIn(s1.title, titles(rappels.NUDGES[("s1", "jour")], 12))
        self.assertIn("13", s1.title + s1.message)  # 25 - 12
        s2 = rappels.plan(30, at(15, 7), day(done=["invite", "session1"]))[0]
        self.assertIn(s2.title, titles(rappels.NUDGES[("s2", "jour")], 30))
        self.assertIn("20", s2.message)  # 50 - 30
        self.assertFalse(s2.urgent)

    def test_le_soir_les_rappels_insistent(self):
        items = rappels.plan(0, at(19, 7), day(done=["invite"]))
        self.assertIn(items[0].title, titles(rappels.NUDGES[("zero", "soir")]))
        self.assertTrue(items[0].urgent)
        self.assertTrue(rappels.plan(30, at(20, 37), day(done=["invite", "session1"]))[0].urgent)

    def test_la_serie_est_en_jeu_tant_que_rien_n_est_envoye(self):
        rien = rappels.plan(0, at(15, 7), day(done=["invite"]), streak=4)[0]
        self.assertIn("Série de 4 jours en jeu", rien.message)
        matin = rappels.plan(0, at(10, 7), day(done=["invite"]), streak=4)[0]
        self.assertNotIn("en jeu", matin.message)
        lance = rappels.plan(5, at(15, 7), day(done=["invite"]), streak=4)[0]
        self.assertNotIn("en jeu", lance.message)

    def test_messages_varies_au_fil_de_la_journee(self):
        vus = {rappels.plan(0, at(h, m), day(done=["invite"]))[0].title for h in range(12, 18) for m in (7, 37)}
        self.assertGreaterEqual(len(vus), 4)

    def test_tous_les_messages_se_remplissent_et_restent_courts(self):
        modeles = [*rappels.INVITES, rappels.INVITE_STARTED]
        for liste in rappels.NUDGES.values():
            modeles.extend(liste)
        for sent in (0, 1, 12, 24, 25, 37, 49):
            for tag, title, message in modeles:
                self.assertTrue(tag.isidentifier())
                self.assertLessEqual(len(rappels.fill(title, sent)), 45)
                self.assertLessEqual(len(rappels.fill(message, sent)), 110)

    def test_fin_de_session_1_annoncee_une_fois(self):
        items = rappels.plan(25, at(14), day())
        self.assertEqual(keys(items), ["session1"])
        self.assertIn("encore 25", items[0].message)
        self.assertEqual(keys(rappels.plan(26, at(14, 30), day(done=["session1"]))), ["nudge"])

    def test_journee_bouclee_annoncee_une_fois(self):
        items = rappels.plan(50, at(18), day(done=["session1"]), streak=5)
        self.assertEqual(keys(items), ["done"])
        self.assertIn("Série : 5 jours", items[0].message)
        self.assertEqual(rappels.plan(55, at(19), day(done=["session1", "done"])), [])

    def test_pas_de_rappel_la_nuit_mais_fin_de_session_oui(self):
        self.assertEqual(rappels.plan(10, at(22), day()), [])
        self.assertEqual(keys(rappels.plan(30, at(23), day())), ["session1"])

    def test_nouveau_jour_repart_de_zero_et_oublie_les_anciens_paliers(self):
        veille = {"date": "2026-12-11", "done": ["session1", "done"], "last_nudge": 1.0, "milestone": 25}
        self.assertEqual(rappels.new_day(veille, "2026-12-12"), {"date": "2026-12-12", "done": [], "last_nudge": None})
        meme_jour = {"date": "2026-12-12", "done": ["session1"], "last_nudge": 5}
        self.assertEqual(rappels.new_day(meme_jour, "2026-12-12"), meme_jour)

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
        self.assertEqual(envoyes, ["Session 1 bouclée !"])
        etat = json.loads(ecritures[0])
        self.assertEqual(etat["done"], ["session1"])

        envoyes, ecritures = self.passage(entries, etat, at(14, 7))
        self.assertEqual(len(envoyes), 1)
        self.assertIn(envoyes[0], titles(rappels.NUDGES[("s2", "jour")], 25))
        etat = json.loads(ecritures[0])

        self.assertEqual(self.passage(entries, etat, at(14, 20)), ([], []))

    def test_invitation_du_matin_une_seule_fois_puis_rappels(self):
        envoyes, ecritures = self.passage({}, None, at(9, 7))
        self.assertEqual(len(envoyes), 1)
        self.assertIn(envoyes[0], titles(rappels.INVITES))
        etat = json.loads(ecritures[0])
        self.assertEqual(etat["done"], ["invite"])
        self.assertEqual(self.passage({}, etat, at(9, 20)), ([], []))
        envoyes, _ = self.passage({}, etat, at(9, 37))
        self.assertIn(envoyes[0], titles(rappels.NUDGES[("zero", "matin")]))

    def test_plus_aucune_notification_de_palier(self):
        entries = {str(i): {"status": "Candidature envoyée", "appliedDate": "2026-12-11"} for i in range(10)}
        envoyes, ecritures = self.passage(entries, {"date": "2026-12-12", "done": [], "last_nudge": None,
                                                    "milestone": 0}, at(8))
        self.assertEqual(envoyes, [])
        self.assertNotIn("milestone", json.loads(ecritures[0]))


class Entretiens(unittest.TestCase):
    """Rappels d'entretien (14/12/2026) et bilan du dimanche."""
    ENTREE = {"x": {"id": "x", "status": "Entretien", "interviewAt": "2026-12-13T14:00", "company": "Randstad",
                    "title": "Magasinier", "location": "Tremblay-en-France", "trajetMin": 40}}

    def paris(self, d, hour, minute=0):
        return datetime(2026, 12, d, hour, minute, tzinfo=HEURE_DE_PARIS)

    def test_veille_a_partir_de_18h_puis_2h_avant(self):
        self.assertEqual(rappels.interview_rappels(self.ENTREE, self.paris(12, 17, 37), {}), [])
        veille = rappels.interview_rappels(self.ENTREE, self.paris(12, 18, 7), {})
        self.assertEqual([k for k, _ in veille], ["x|2026-12-13T14:00|veille"])
        self.assertIn("demain à 14 h", veille[0][1].title)
        self.assertEqual(rappels.interview_rappels(self.ENTREE, self.paris(12, 18, 37), {veille[0][0]: 1}), [])
        self.assertEqual(rappels.interview_rappels(self.ENTREE, self.paris(13, 11, 37), {veille[0][0]: 1}), [])
        jour = rappels.interview_rappels(self.ENTREE, self.paris(13, 12, 7), {veille[0][0]: 1})
        self.assertEqual([k for k, _ in jour], ["x|2026-12-13T14:00|jour"])
        self.assertIn("Entretien à 14 h chez Randstad", jour[0][1].title)
        self.assertIn("40 min", jour[0][1].message)
        self.assertTrue(jour[0][1].urgent)
        self.assertEqual(rappels.interview_rappels(self.ENTREE, self.paris(13, 14, 7), {}), [])  # passé

    def test_sans_date_ou_autre_statut_rien(self):
        sans = {"y": {"id": "y", "status": "Entretien"}}
        refus = {"z": {**self.ENTREE["x"], "id": "z", "status": "Refus"}}
        self.assertEqual(rappels.interview_rappels(sans, self.paris(12, 20), {}), [])
        self.assertEqual(rappels.interview_rappels(refus, self.paris(13, 13), {}), [])

    def test_bilan_de_la_semaine(self):
        entries = {f"a{k}": {"appliedDate": "2026-12-08"} for k in range(30)}
        entries.update({f"b{k}": {"appliedDate": "2026-12-01"} for k in range(10)})
        dimanche = self.paris(13, 19, 7)
        entries["iv"] = {"status": "Entretien", "company": "Randstad", "trackedAt": dimanche.timestamp() * 1000 - 3600e3}
        bilan = rappels.week_summary(entries, dimanche)
        self.assertEqual(bilan.title, "Bilan de ta semaine")
        self.assertIn("30 candidatures cette semaine, soit 4 par jour (contre 10 la semaine d'avant).", bilan.message)
        self.assertIn("Meilleur jour : mardi (30).", bilan.message)
        self.assertIn("Entretien : Randstad", bilan.message)
        self.assertEqual(rappels.week_key(dimanche.date()), "2026-W50")


if __name__ == "__main__":
    unittest.main()
