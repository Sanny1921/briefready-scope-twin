"""Taking one scope item out: what it causes, what could replace it, and what
saving it does to the project.

The consequences are arithmetic on two real engine runs, so they are tested as
arithmetic. The replacements are written by a model, so that half is tested with
a stand-in for the provider chain: the contract (2-3 replacements, what it keeps,
what it gives up, whole hours) is checked without a network call.
"""
import copy
import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api"))

import engine  # noqa: E402
import removal  # noqa: E402
import service  # noqa: E402

BRIEF = ("We run a small bakery in Pune and we need a website. Customers should be able to see our "
         "cakes and pastries, add them to a basket and place an order for pickup. People should be able "
         "to make an account and see their past orders. We want a search box that feels fast and "
         "modern, though we can decide how it should work later. We also want a page about the bakery "
         "and a contact form.")


def replacement(name="Take orders by phone and enter them by hand", low=4, high=8):
    return {
        "name": name,
        "implementation": "The bakery takes the order on the phone and writes it into a shared sheet, and "
                          "confirms pickup by a text message the same day.",
        "keeps": ["Orders still arrive with a pickup time", "No new software has to be built or hosted"],
        "gives_up": ["The bakery answers every order by hand", "Nothing shows the customer what is in stock"],
        "effort": {"low": low, "high": high},
    }


def answer(*items):
    return json.dumps({"replacements": list(items)})


class RemovalTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.analysis = service.analyse_brief(BRIEF, allow_llm=False)
        cls.project = cls.analysis["project"]

    def by_category(self, category):
        return next(req for req in self.project["requirements"] if req["category"] == category)

    # ------------------------------------------------------------------
    # Resolving what to remove
    # ------------------------------------------------------------------

    def test_a_requirement_resolves_to_its_own_line(self):
        auth = self.by_category("Authentication")
        item = removal._resolve(self.project, {"kind": "requirement", "requirement_id": auth["id"]})
        self.assertEqual(item["kind"], "requirement")
        self.assertEqual(item["title"], auth["title"])

    def test_a_link_that_is_not_there_is_refused(self):
        with self.assertRaises(ValueError):
            removal._resolve(self.project, {"kind": "dependency", "from": "R9", "to": "R8"})

    def test_an_unknown_kind_is_refused(self):
        with self.assertRaises(ValueError):
            removal._resolve(self.project, {"kind": "decision", "requirement_id": "R1"})

    # ------------------------------------------------------------------
    # The consequences
    # ------------------------------------------------------------------

    def test_removing_a_requirement_matches_two_real_runs(self):
        auth = self.by_category("Authentication")
        report = removal.impact(self.analysis, {"kind": "requirement", "requirement_id": auth["id"]},
                                rate=1200)["impact"]
        # A copy: these requirement dicts are shared by every test in the class.
        remaining = copy.deepcopy([req for req in self.project["requirements"] if req["id"] != auth["id"]])
        for requirement in remaining:
            requirement["depends_on"] = [dep for dep in requirement["depends_on"] if dep != auth["id"]]
        after = engine.rebuild(dict(self.project, requirements=remaining))
        self.assertEqual(report["effort"]["after"]["low"], after["effort"]["low"])
        self.assertEqual(report["effort"]["after"]["high"], after["effort"]["high"])
        self.assertEqual(report["effort"]["saved"]["low"],
                         self.analysis["effort"]["low"] - after["effort"]["low"])
        self.assertEqual(report["requirements"]["after"], len(remaining))

    def test_what_depended_on_it_is_named(self):
        auth = self.by_category("Authentication")
        report = removal.impact(self.analysis, {"kind": "requirement", "requirement_id": auth["id"]})["impact"]
        titles = [row["title"] for row in report["breaks"]]
        dependents = [req["title"] for req in self.project["requirements"] if auth["id"] in req["depends_on"]]
        self.assertEqual(sorted(titles), sorted(dependents))
        self.assertTrue(titles)
        # Everything further down the chain is counted, not listed as a break.
        self.assertGreater(report["downstream"], len(titles) - 1)

    def test_the_cost_is_the_hours_at_the_rate_given(self):
        catalog = self.by_category("Payments")
        report = removal.impact(self.analysis, {"kind": "requirement", "requirement_id": catalog["id"]},
                                rate=1000)["impact"]
        self.assertEqual(report["cost"]["saved"]["low"], report["effort"]["saved"]["low"] * 1000)
        self.assertEqual(report["cost"]["saved"]["high"], report["effort"]["saved"]["high"] * 1000)
        self.assertIsNone(removal.impact(self.analysis,
                                         {"kind": "requirement", "requirement_id": catalog["id"]},
                                         rate=None)["impact"]["cost"]["saved"])

    def test_the_plan_row_carries_the_seven_numbers(self):
        catalog = self.by_category("Payments")
        report = removal.impact(self.analysis, {"kind": "requirement", "requirement_id": catalog["id"]},
                                rate=1200)["impact"]
        for side in ("before", "after"):
            row = report["plan"][side]
            for key in ("requirements", "links", "effort", "cost", "complexity", "risks", "decisions"):
                self.assertIn(key, row)
        self.assertEqual(report["plan"]["before"]["requirements"], len(self.project["requirements"]))
        self.assertEqual(report["plan"]["after"]["requirements"], len(self.project["requirements"]) - 1)

    def test_a_link_moves_no_hours_and_says_so(self):
        edge = engine.graph_edges(self.project["requirements"])[0]
        report = removal.impact(self.analysis, {"kind": "dependency", "from": edge["from"], "to": edge["to"]},
                                rate=1200)["impact"]
        self.assertEqual(report["effort"]["saved"], {"low": 0, "high": 0})
        self.assertEqual(report["links"]["lost"], 1)
        self.assertEqual(report["dependency_count"], 1)
        self.assertTrue(any("No hours" in note or "ordering rule" in note for note in report["notes"]))

    def test_a_link_that_is_the_only_path_is_reported_as_such(self):
        requirements = self.project["requirements"]
        cart = next(req for req in requirements if req["category"] == "Shopping Cart")
        auth = self.by_category("Authentication")
        report = removal.impact(self.analysis, {"kind": "dependency", "from": cart["id"], "to": auth["id"]})["impact"]
        self.assertFalse(report["still_reaches"])

    def test_the_panel_admits_what_it_cannot_know(self):
        catalog = self.by_category("Payments")
        report = removal.impact(self.analysis, {"kind": "requirement", "requirement_id": catalog["id"]})["impact"]
        self.assertGreaterEqual(len(report["cannot_know"]), 3)
        self.assertTrue(any("not a quote" in line for line in report["cannot_know"]))

    def test_the_last_requirement_cannot_be_removed(self):
        only = {"title": "One line", "brief": "One line only.", "engine": "rules",
                "requirements": [dict(self.project["requirements"][0])]}
        with self.assertRaises(ValueError):
            removal.impact({"project": only}, {"kind": "requirement",
                                               "requirement_id": only["requirements"][0]["id"]})

    # ------------------------------------------------------------------
    # What could take its place
    # ------------------------------------------------------------------

    def test_replacements_are_read_back_in_the_screens_shape(self):
        catalog = self.by_category("Payments")
        item = {"kind": "requirement", "requirement_id": catalog["id"]}
        with mock.patch.object(removal.providers, "ask",
                               return_value={"text": answer(replacement(), replacement("Ask the bakery by text", 2, 4))}):
            result = removal.replacements(self.analysis, item)
        self.assertEqual(len(result["replacements"]), 2)
        first = result["replacements"][0]
        for key in ("id", "name", "implementation", "keeps", "gives_up", "effort"):
            self.assertIn(key, first)
        self.assertEqual(first["effort"]["hours"], 6)
        self.assertTrue(first["keeps"] and first["gives_up"])

    def test_an_answer_that_breaks_the_contract_is_asked_once_more(self):
        catalog = self.by_category("Payments")
        broken = json.dumps({"replacements": [{"name": "One option"}]})
        with mock.patch.object(removal.providers, "ask",
                               side_effect=[{"text": broken},
                                            {"text": answer(replacement(), replacement("Ask the bakery by text", 2, 4))}]) as ask:
            result = removal.replacements(self.analysis, {"kind": "requirement", "requirement_id": catalog["id"]})
        self.assertEqual(ask.call_count, 2)
        self.assertEqual(len(result["replacements"]), 2)

    def test_a_second_broken_answer_is_an_error_not_a_canned_list(self):
        catalog = self.by_category("Payments")
        broken = json.dumps({"replacements": [{"name": "One option"}]})
        with mock.patch.object(removal.providers, "ask", return_value={"text": broken}):
            with self.assertRaises(ValueError):
                removal.replacements(self.analysis, {"kind": "requirement", "requirement_id": catalog["id"]})

    def test_the_prompt_carries_the_project_and_the_removal(self):
        catalog = self.by_category("Payments")
        item = removal._resolve(self.project, {"kind": "requirement", "requirement_id": catalog["id"]})
        facts = removal.impact(self.analysis, {"kind": "requirement", "requirement_id": catalog["id"]})["impact"]
        prompt = removal.build_prompt(self.analysis, item, facts)
        self.assertIn("bakery in Pune", prompt)
        self.assertIn(catalog["title"], prompt)
        self.assertIn("Hours:", prompt)

    # ------------------------------------------------------------------
    # Keeping it
    # ------------------------------------------------------------------

    def test_saving_a_removal_builds_the_scenario_the_comparison_reads(self):
        catalog = self.by_category("Payments")
        result = removal.apply(self.analysis, {"kind": "requirement", "requirement_id": catalog["id"]},
                               rate=1200)
        scenario = result["scenario"]
        impact = scenario["impact"]
        self.assertNotIn(catalog["id"], [req["id"] for req in result["project"]["requirements"]])
        self.assertEqual(scenario["baseline_fingerprint"], self.analysis["fingerprint"])
        self.assertNotEqual(result["fingerprint"], self.analysis["fingerprint"])
        # The fields the store's comparison reads off a saved scenario.
        self.assertIn("before", impact["effort"])
        self.assertIn("after", impact["effort"])
        self.assertIn("delta", impact["effort"])
        self.assertIsInstance(impact["dependency_count"], int)
        self.assertIsInstance(impact["risks"], list)
        self.assertIsInstance(impact["decisions"], list)
        self.assertTrue(scenario["change_text"].startswith('Removed "'))

    def test_a_replacement_is_added_as_a_proposed_line_and_costs_its_own_hours(self):
        catalog = self.by_category("Payments")
        item = {"kind": "requirement", "requirement_id": catalog["id"]}
        without = removal.apply(self.analysis, item, None, 1200)
        with_replacement = removal.apply(self.analysis, item, replacement(low=6, high=10), 1200)
        added = [req for req in with_replacement["project"]["requirements"] if req.get("replacement")]
        self.assertEqual(len(added), 1)
        self.assertTrue(added[0]["proposed"])
        self.assertEqual(added[0]["effort"], {"low": 7, "high": 9})
        self.assertEqual(added[0]["replacement"]["name"], replacement()["name"])
        self.assertGreater(with_replacement["removal"]["effort"]["after"]["low"],
                           without["removal"]["effort"]["after"]["low"])
        self.assertIn("added in its place", " ".join(with_replacement["change"]["lines"]))

    def test_saving_a_link_removal_keeps_the_link_out(self):
        edge = engine.graph_edges(self.project["requirements"])[0]
        result = removal.apply(self.analysis, {"kind": "dependency", "from": edge["from"], "to": edge["to"]})
        dependent = next(req for req in result["project"]["requirements"] if req["id"] == edge["from"])
        self.assertNotIn(edge["to"], dependent["depends_on"])

    def test_the_route_answers_all_three_actions(self):
        catalog = self.by_category("Payments")
        item = {"kind": "requirement", "requirement_id": catalog["id"]}
        read = service.remove_scope_item({"action": "impact", "analysis": self.analysis, "item": item, "rate": 1200})
        self.assertIn("impact", read)
        self.assertNotIn("project", read)  # the read does not hand back a second copy of the plan
        with mock.patch.object(removal.providers, "ask",
                               return_value={"text": answer(replacement(), replacement("Ask the bakery by text", 2, 4))}):
            suggest = service.remove_scope_item({"action": "replace", "analysis": self.analysis, "item": item,
                                                 "impact": read["impact"]})
        self.assertEqual(len(suggest["replacements"]), 2)
        kept = service.remove_scope_item({"action": "apply", "analysis": self.analysis, "item": item, "rate": 1200})
        self.assertIn("scenario", kept)

    def test_an_unknown_action_is_refused(self):
        with self.assertRaises(ValueError):
            service.remove_scope_item({"action": "delete", "analysis": self.analysis,
                                       "item": {"kind": "requirement", "requirement_id": "R1"}})


if __name__ == "__main__":
    unittest.main()
