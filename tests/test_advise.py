"""The requirement advisor: necessity, criticality and what removal costs.

The promises this module makes are arithmetic, so they are checked as
arithmetic: removing a requirement re-runs the engine, and the numbers match
that run. Alternative approaches are proposed by a model and tested in
test_altways.py.
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api"))

import advise  # noqa: E402
import engine  # noqa: E402
import service  # noqa: E402

BRIEF = ("E-commerce website with user authentication, product listings, "
         "shopping cart and checkout.")


class AdvisorTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.analysis = service.analyse_brief(BRIEF, allow_llm=False)
        cls.project = cls.analysis["project"]

    def advise(self, requirement_id):
        return advise.advise(self.analysis, requirement_id)

    def test_every_requirement_answers_without_error(self):
        for requirement in self.project["requirements"]:
            answer = self.advise(requirement["id"])
            self.assertEqual(answer["requirement"]["id"], requirement["id"])
            self.assertIn(answer["necessity"]["level"], advise.LEVEL_ORDER)
            self.assertTrue(answer["necessity"]["reasons"])

    def test_a_requirement_others_need_is_essential(self):
        answer = self.advise("R1")  # authentication
        self.assertGreaterEqual(len(answer["necessity"]["dependents"]), 2)
        self.assertEqual(answer["necessity"]["level"], "essential")
        self.assertEqual(answer["criticality"]["technical"]["label"], "high")

    def test_removal_matches_a_real_engine_run(self):
        answer = self.advise("R1")
        remaining = [req for req in self.project["requirements"] if req["id"] != "R1"]
        after = engine.analyse(self.project["brief"], remaining, self.project["engine"])
        self.assertEqual(answer["consequences"]["remove"]["effort_saved"]["low"],
                         self.analysis["effort"]["low"] - after["effort"]["low"])
        self.assertEqual(answer["consequences"]["remove"]["links_lost"],
                         self.analysis["metrics"]["dependencies"] - after["metrics"]["dependencies"])
        self.assertEqual(answer["consequences"]["remove"]["requirements_after"], len(remaining))

    def test_removal_names_what_breaks(self):
        answer = self.advise("R1")
        breaks = {item["id"] for item in answer["consequences"]["remove"]["breaks"]}
        expected = {req["id"] for req in self.project["requirements"] if "R1" in (req.get("depends_on") or [])}
        self.assertEqual(breaks, expected)

    def test_removing_the_only_requirement_does_not_crash(self):
        single = {"project": {"title": "One", "brief": BRIEF, "engine": "rules", "requirements": [
            {"id": "R1", "title": "Sign-in", "category": "Authentication", "status": "confirmed",
             "confidence": 1.0, "evidence": "", "assumptions": [], "depends_on": [], "work_items": [
                 {"key": "auth_core", "label": "Sign-in", "hours": 18}], "effort": {"low": 15, "high": 21}}]},
            "fingerprint": "x", "metrics": {}, "effort": {"low": 15, "high": 21}, "risks": []}
        answer = advise.advise(single, "R1")
        self.assertEqual(answer["consequences"]["remove"]["requirements_after"], 0)
        self.assertEqual(answer["consequences"]["remove"]["breaks"], [])

    def test_an_unknown_requirement_is_a_clear_error(self):
        with self.assertRaises(ValueError):
            advise.advise(self.analysis, "R999")


if __name__ == "__main__":
    unittest.main()
