"""The requirement advisor.

The promises this module makes are arithmetic, so they are checked as
arithmetic: removing a requirement re-runs the engine, the numbers match that
run, an alternative costs what its own work items cost, and every curated
option carries a real disadvantage and a privacy line rather than only a pitch.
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

    def test_an_alternative_costs_what_its_items_cost(self):
        answer = self.advise("R1")
        self.assertTrue(answer["alternatives"])
        for option in answer["alternatives"]:
            items = option["delta"]["items"]
            expected = advise._cost_from_items(items)
            self.assertEqual(option["delta"]["alternative_effort"]["low"], expected["low"])
            self.assertEqual(option["delta"]["alternative_effort"]["high"], expected["high"])

    def test_the_alternative_delta_is_the_difference_from_the_current_line(self):
        answer = self.advise("R1")
        current = answer["requirement"]["effort"]
        for option in answer["alternatives"]:
            alt = option["delta"]["alternative_effort"]
            self.assertEqual(option["delta"]["effort"]["low"], alt["low"] - current["low"])
            self.assertEqual(option["delta"]["effort"]["high"], alt["high"] - current["high"])

    def test_a_cheaper_authentication_option_is_cheaper(self):
        answer = self.advise("R1")
        by_name = {option["name"]: option for option in answer["alternatives"]}
        magic = by_name["Magic-link sign-in"]["delta"]["effort"]
        self.assertLess(magic["low"], 0)
        self.assertIn("Anonymous sessions with an optional account", by_name)

    def test_every_curated_option_has_a_disadvantage_and_a_privacy_line(self):
        for category, options in advise.ALTERNATIVES.items():
            self.assertTrue(options, category)
            for option in options:
                self.assertTrue(option["disadvantages"], option["name"])
                self.assertTrue(option["privacy"], option["name"])
                self.assertTrue(option["tradeoffs"], option["name"])
                self.assertTrue(option["items"], option["name"])

    def test_an_uncurated_category_still_answers_with_structural_options(self):
        """No curated library must not mean an empty panel."""
        answer = self.advise("R7")  # Delivery and returns, category Other
        self.assertFalse(answer["curated"])
        self.assertGreaterEqual(len(answer["alternatives"]), 2)
        for option in answer["alternatives"]:
            self.assertTrue(option["how"])
            self.assertTrue(option["advantages"])
            self.assertTrue(option["disadvantages"], option["name"])
            self.assertTrue(option["privacy"])
            self.assertTrue(option["tradeoffs"])
            self.assertTrue(option["delta"]["items"], option["name"])

    def test_generated_options_cost_what_their_own_items_cost(self):
        """A generated option's hours are its items' hours, same as a curated one."""
        answer = self.advise("R7")
        for option in answer["alternatives"]:
            hours = sum(int(item.get("hours") or 0) for item in option["delta"]["items"])
            self.assertEqual(option["delta"]["alternative_effort"]["hours"], hours, option["name"])
            self.assertEqual(
                option["delta"]["effort"]["low"],
                option["delta"]["alternative_effort"]["low"] - option["delta"]["current_effort"]["low"],
                option["name"],
            )

    def test_a_managed_service_option_is_cheaper_than_building(self):
        answer = self.advise("R7")
        managed = [option for option in answer["alternatives"] if option["name"].startswith("Use an existing")]
        self.assertTrue(managed)
        self.assertLess(managed[0]["delta"]["alternative_effort"]["hours"],
                        managed[0]["delta"]["current_effort"]["hours"])
        self.assertIn("third-party", " ".join(managed[0]["privacy"]))

    def test_an_unknown_requirement_is_a_clear_error(self):
        with self.assertRaises(ValueError):
            advise.advise(self.analysis, "R999")


if __name__ == "__main__":
    unittest.main()
