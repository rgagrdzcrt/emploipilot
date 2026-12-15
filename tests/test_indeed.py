"""Tests de la lecture des confirmations de candidature Indeed (indeed_candidatures.py), sans réseau.

Lancer : python -m unittest discover -s tests -p "test_indeed.py"
"""
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import indeed_candidatures as ic  # noqa: E402

HTML = ('<html><body><p>Votre candidature a bien été envoyée à Carrefour.</p>'
        '<a href="https://fr.indeed.com/viewjob?jk=0123456789abcdef&amp;from=app">Magasinier H/F</a>'
        '<p>Carrefour - Paris (75)</p></body></html>')


class Lecture(unittest.TestCase):
    def test_confirmation(self):
        app = ic.parse_application("Candidature envoyée : Magasinier H/F chez Carrefour", {"text/html": HTML})
        self.assertEqual((app["jk"], app["title"], app["company"]), ("0123456789abcdef", "Magasinier H/F", "Carrefour"))
        self.assertEqual(app["url"], "https://fr.indeed.com/viewjob?jk=0123456789abcdef")

    def test_objet_candidatures_via_indeed(self):
        app = ic.parse_application("Candidatures via Indeed : Stockiste - Monoprix", {"text/html": HTML})
        self.assertEqual(app["company"], "Monoprix")

    def test_pas_une_confirmation(self):
        for subject in ("Finalisez votre candidature chez Carrefour", "Votre candidature a été consultée",
                        "Votre candidature n'a pas été retenue"):
            self.assertIsNone(ic.parse_application(subject, {"text/html": HTML}), subject)


class Liaison(unittest.TestCase):
    offers = [{"id": "ind_1", "title": "Magasinier H/F", "company": "Carrefour",
               "url": "https://fr.indeed.com/viewjob?jk=0123456789abcdef"},
              {"id": "hw_2", "title": "Stockiste (H/F)", "company": "Monoprix", "url": "https://hellowork.com/2"}]

    def app(self, **kw):
        return {"jk": "", "url": "", "title": "", "company": "", "location": "", "date": "2026-12-15T09:00:00+00:00",
                "appliedDate": "2026-12-15", **kw}

    def test_par_jk_puis_par_titre_et_entreprise(self):
        self.assertEqual(ic.match_offer(self.app(jk="0123456789abcdef"), self.offers)["id"], "ind_1")
        self.assertEqual(ic.match_offer(self.app(title="Stockiste", company="MONOPRIX"), self.offers)["id"], "hw_2")
        self.assertIsNone(ic.match_offer(self.app(title="Cariste", company="Monoprix"), self.offers))

    def test_etat_du_gist(self):
        state = {"entries": {"hw_2": {"id": "hw_2", "status": "Entretien", "appliedDate": "2026-12-01"}}}
        apps = [self.app(jk="0123456789abcdef"), self.app(title="Stockiste", company="Monoprix"),
                self.app(jk="fedcba9876543210", title="Cariste", company="Leclerc", url="https://fr.indeed.com/viewjob?jk=fedcba9876543210")]
        added, known = ic.apply_to_state(state, apps, self.offers, now_ms=5)
        self.assertEqual([a[0] for a in added], ["ind_1", "indeed_fedcba9876543210"])
        self.assertEqual(known, ["hw_2"])  # déjà suivie : intacte
        self.assertEqual(state["entries"]["hw_2"]["status"], "Entretien")
        e = state["entries"]["indeed_fedcba9876543210"]
        self.assertEqual((e["status"], e["appliedDate"], e["trackedAt"], e["category"]), ("Candidature envoyée", "2026-12-15", 5, "stock"))
        # Deuxième passage : rien de nouveau.
        self.assertEqual(ic.apply_to_state(state, apps, self.offers)[0], [])


if __name__ == "__main__":
    unittest.main()
