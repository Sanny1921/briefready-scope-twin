"""Alternative approaches: what the model is asked, what is refused, and what
applying one does to the project.

Two halves are tested apart. The proposal half is tested with a stand-in for the
provider chain, so the contract (2-3 alternatives, real trade-offs, hours) is
checked without a network call. The apply half never touches a model at all, so
it is tested as arithmetic: hours move, links are recomputed, the original is
kept, and undo puts it back exactly.
"""
import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api"))

import altways  # noqa: E402
import engine  # noqa: E402
import service  # noqa: E402

BRIEF = ("We run a small bakery in Pune and we need a website. Customers should be able to see our "
         "cakes and pastries, add them to a basket and place an order for pickup. People should be able "
         "to make an account and see their past orders. We want a search box that feels fast and "
         "modern, though we can decide how it should work later. We also want a page about the bakery "
         "and a contact form.")


def answer(*items):
    return json.dumps({"alternatives": list(items)})


def option(name="Database-backed search on the product table", low=8, high=12, tradeoffs=None):
    return {
        "name": name,
        "implementation": "Search reads the product table directly with a plain SQL query over name and "
                          "description, so nothing new has to be hosted or paid for.",
        "advantages": ["No new service to run or pay for", "Results follow the catalogue the moment it changes"],
        "tradeoffs": tradeoffs if tradeoffs is not None else [
            "No typo tolerance and no relevance ranking", "Slow once the catalogue is very large"],
        "effort": {"low": low, "high": high},
        "impact": {
            "dependencies": "Needs the product data model that the catalogue work already builds.",
            "scope": "Nothing else in the brief moves.",
            "cost": "Cheaper than the planned line by a few hours.",
            "timeline": "Can ship with the catalogue, in the same week.",
        },
    }


class FakeChain:
    """A stand-in for providers.ask that records the prompts it was given."""

    def __init__(self, *replies):
        self.replies = list(replies)
        self.prompts = []

    def __call__(self, prompt, schema, **kwargs):
        self.prompts.append(prompt)
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return {"text": reply, "provider": "fake", "model": "fake-1", "attempts": ["fake:ok"]}


class ProposalTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.analysis = service.analyse_brief(BRIEF, allow_llm=False)
        cls.project = cls.analysis["project"]
        cls.search = next(req for req in cls.project["requirements"] if req["category"] == "Search")

    def test_the_prompt_carries_the_project_not_just_the_category(self):
        chain = FakeChain(answer(option(), option(name="Hosted search service", low=6, high=9)))
        with mock.patch.object(altways.providers, "ask", chain):
            altways.analyse(self.analysis, self.search["id"])
        prompt = chain.prompts[0]
        self.assertIn("bakery in Pune", prompt)                       # the client's own brief
        self.assertIn(self.search["title"], prompt)                   # the requirement itself
        self.assertIn("status unclear", prompt)                       # its status
        self.assertIn("feels fast and modern", prompt)                # the brief's own words for it
        self.assertIn("Depends on:", prompt)                          # its links
        self.assertIn("Status mix:", prompt)                          # the rest of the plan
        self.assertIn("Estimate:", prompt)                            # the current line's hours

    def test_two_alternatives_come_back_with_their_effort_against_the_current_line(self):
        chain = FakeChain(answer(option(), option(name="Hosted search service", low=6, high=9)))
        with mock.patch.object(altways.providers, "ask", chain):
            result = altways.analyse(self.analysis, self.search["id"])
        self.assertEqual(len(result["alternatives"]), 2)
        current = result["current"]["effort"]
        for alternative in result["alternatives"]:
            self.assertEqual(alternative["delta"]["low"], alternative["effort"]["low"] - current["low"])
            self.assertEqual(alternative["delta"]["high"], alternative["effort"]["high"] - current["high"])
            self.assertTrue(alternative["tradeoffs"])
            self.assertTrue(alternative["impact"]["timeline"])
        self.assertEqual(result["alternatives"][0]["id"], "A1")

    def test_a_broken_answer_is_sent_back_once_with_the_problems(self):
        thin = answer(option(tradeoffs=[]), option(name="Hosted search service"))
        chain = FakeChain(thin, answer(option(), option(name="Hosted search service")))
        with mock.patch.object(altways.providers, "ask", chain):
            result = altways.analyse(self.analysis, self.search["id"])
        self.assertEqual(len(chain.prompts), 2)
        self.assertIn("fewer than 2 trade-offs", chain.prompts[1])
        self.assertEqual(len(result["alternatives"]), 2)

    def test_an_answer_that_stays_broken_is_an_error_not_a_canned_list(self):
        broken = answer(option(tradeoffs=[]), option(name="Hosted search service"))
        chain = FakeChain(broken, broken)
        with mock.patch.object(altways.providers, "ask", chain):
            with self.assertRaises(ValueError) as caught:
                altways.analyse(self.analysis, self.search["id"])
        self.assertIn("trade-offs", str(caught.exception))
        self.assertEqual(len(chain.prompts), 2)

    def test_a_single_alternative_is_not_enough(self):
        chain = FakeChain(answer(option()), answer(option()))
        with mock.patch.object(altways.providers, "ask", chain):
            with self.assertRaises(ValueError):
                altways.analyse(self.analysis, self.search["id"])

    def test_the_same_approach_twice_is_collapsed_to_one(self):
        chain = FakeChain(answer(option(), option(), option(name="Hosted search service")))
        with mock.patch.object(altways.providers, "ask", chain):
            result = altways.analyse(self.analysis, self.search["id"])
        self.assertEqual([item["name"] for item in result["alternatives"]],
                         ["Database-backed search on the product table", "Hosted search service"])

    def test_a_provider_failure_reads_as_one_sentence(self):
        chain = FakeChain(RuntimeError("gemini#1/gemini-3.5-flash-lite:failed(HTTP 429 quota)"))
        with mock.patch.object(altways.providers, "ask", chain):
            with self.assertRaises(ValueError) as caught:
                altways.analyse(self.analysis, self.search["id"])
        sentence = str(caught.exception)
        self.assertIn("Try again", sentence)
        self.assertNotIn("gemini", sentence)
        self.assertNotIn("429", sentence)

    def test_proposing_never_changes_the_project(self):
        before = json.dumps(self.analysis["project"], sort_keys=True)
        chain = FakeChain(answer(option(), option(name="Hosted search service")))
        with mock.patch.object(altways.providers, "ask", chain):
            altways.analyse(self.analysis, self.search["id"])
        self.assertEqual(json.dumps(self.analysis["project"], sort_keys=True), before)

    def test_an_unknown_requirement_is_a_clear_error(self):
        with self.assertRaises(ValueError):
            altways.analyse(self.analysis, "R999")


class ApplyTests(unittest.TestCase):
    def setUp(self):
        self.analysis = service.analyse_brief(BRIEF, allow_llm=False)
        self.project = self.analysis["project"]
        self.search = next(req for req in self.project["requirements"] if req["category"] == "Search")
        self.alternative = altways.clean(json.loads(answer(option(low=8, high=12))))[0]

    def test_applying_replaces_the_line_with_the_approach_and_its_hours(self):
        result = altways.apply(self.analysis, self.search["id"], self.alternative)
        line = next(req for req in result["project"]["requirements"] if req["id"] == self.search["id"])
        self.assertEqual(line["approach"]["name"], self.alternative["name"])
        self.assertEqual(len(line["work_items"]), 1)
        self.assertEqual(line["work_items"][0]["hours"], 10)                 # the middle of 8-12
        self.assertEqual(line["effort"], engine.requirement_effort(line["work_items"]))
        self.assertEqual(line["title"], self.search["title"])                # the requirement itself is kept
        self.assertEqual(line["status"], self.search["status"])

    def test_the_project_effort_range_moves_with_it(self):
        before = self.analysis["effort"]
        result = altways.apply(self.analysis, self.search["id"], self.alternative)
        self.assertEqual(result["effort"]["total_hours"], engine.compute_effort(result["project"]["requirements"])["total_hours"])
        self.assertNotEqual(result["effort"]["low"], before["low"])
        self.assertEqual(result["change"]["project_effort"]["before"]["low"], before["low"])
        self.assertEqual(result["change"]["project_effort"]["after"]["low"], result["effort"]["low"])

    def test_the_baseline_fingerprint_moves(self):
        result = altways.apply(self.analysis, self.search["id"], self.alternative)
        self.assertNotEqual(result["fingerprint"], self.analysis["fingerprint"])

    def test_the_original_approach_is_kept_on_the_line(self):
        original_items = json.loads(json.dumps(self.search["work_items"]))
        result = altways.apply(self.analysis, self.search["id"], self.alternative)
        line = next(req for req in result["project"]["requirements"] if req["id"] == self.search["id"])
        self.assertEqual(len(line["approach_history"]), 1)
        kept = line["approach_history"][0]
        self.assertEqual(kept["work_items"], original_items)
        self.assertEqual(kept["effort"], self.search["effort"])
        self.assertTrue(kept["replaced_at"])
        self.assertTrue(result["change"]["original_kept"])

    def test_what_changed_is_spelled_out(self):
        result = altways.apply(self.analysis, self.search["id"], self.alternative)
        change = result["change"]
        self.assertEqual(change["action"], "applied")
        self.assertEqual(change["requirement_id"], self.search["id"])
        self.assertIn("to", change)
        self.assertEqual(len(change["lines"]), 4)
        self.assertIn("project moves", change["lines"][2])

    def test_dependencies_are_recomputed_from_the_category_rules(self):
        result = altways.apply(self.analysis, self.search["id"], self.alternative)
        requirements = result["project"]["requirements"]
        expected = {req["id"]: sorted(req["depends_on"]) for req in requirements}
        edges = engine.infer_dependencies(requirements)
        for edge in edges:
            self.assertIn(edge["to"], expected[edge["from"]])
        self.assertEqual(result["metrics"]["dependencies"], len(engine.graph_edges(requirements)))

    def test_no_model_is_called_to_apply(self):
        with mock.patch.object(altways.providers, "ask", side_effect=AssertionError("a model was called")):
            altways.apply(self.analysis, self.search["id"], self.alternative)

    def test_other_lines_are_left_alone(self):
        before = {req["id"]: json.dumps(req["work_items"], sort_keys=True) for req in self.project["requirements"]}
        result = altways.apply(self.analysis, self.search["id"], self.alternative)
        for req in result["project"]["requirements"]:
            if req["id"] == self.search["id"]:
                continue
            self.assertEqual(json.dumps(req["work_items"], sort_keys=True), before[req["id"]])

    def test_undo_puts_the_original_back_exactly(self):
        applied = altways.apply(self.analysis, self.search["id"], self.alternative)
        undone = altways.undo(applied, self.search["id"])
        line = next(req for req in undone["project"]["requirements"] if req["id"] == self.search["id"])
        self.assertEqual(line["work_items"], self.search["work_items"])
        self.assertEqual(line["effort"], self.search["effort"])
        self.assertNotIn("approach", line)
        self.assertNotIn("approach_history", line)
        self.assertEqual(undone["effort"]["low"], self.analysis["effort"]["low"])
        self.assertEqual(undone["fingerprint"], self.analysis["fingerprint"])
        self.assertEqual(undone["change"]["action"], "undone")

    def test_undo_without_an_applied_approach_is_an_error(self):
        with self.assertRaises(ValueError):
            altways.undo(self.analysis, self.search["id"])

    def test_two_applies_are_two_records_and_undo_walks_back_one_step(self):
        first = altways.apply(self.analysis, self.search["id"], self.alternative)
        second_alternative = altways.clean(json.loads(answer(option(name="Hosted search service", low=6, high=9))))[0]
        second = altways.apply(first, self.search["id"], second_alternative)
        line = next(req for req in second["project"]["requirements"] if req["id"] == self.search["id"])
        self.assertEqual(len(line["approach_history"]), 2)
        self.assertEqual(line["approach"]["name"], "Hosted search service")
        back = altways.undo(second, self.search["id"])
        line = next(req for req in back["project"]["requirements"] if req["id"] == self.search["id"])
        self.assertEqual(line["approach"]["name"], self.alternative["name"])
        self.assertEqual(len(line["approach_history"]), 1)

    def test_an_approach_without_hours_is_refused(self):
        broken = dict(self.alternative, effort={"low": None, "high": None})
        with self.assertRaises(ValueError):
            altways.apply(self.analysis, self.search["id"], broken)

    def test_the_envelope_has_everything_the_screen_reads(self):
        result = altways.apply(self.analysis, self.search["id"], self.alternative)
        for key in ("project", "fingerprint", "graph", "effort", "metrics", "risks",
                    "decisions", "questions", "suggestions", "engine", "change"):
            self.assertIn(key, result)
        self.assertEqual(result["engine"], self.analysis["engine"])


class ServiceRouteTests(unittest.TestCase):
    def setUp(self):
        self.analysis = service.analyse_brief(BRIEF, allow_llm=False)
        self.project = self.analysis["project"]
        self.search = next(req for req in self.project["requirements"] if req["category"] == "Search")

    def body(self, **extra):
        payload = {"analysis": self.analysis, "requirement_id": self.search["id"]}
        payload.update(extra)
        return payload

    def test_the_route_proposes_through_the_service(self):
        chain = FakeChain(answer(option(), option(name="Hosted search service")))
        with mock.patch.object(altways.providers, "ask", chain):
            result = service.alternative_approaches(self.body())
        self.assertEqual(len(result["alternatives"]), 2)

    def test_the_route_applies_and_returns_the_project(self):
        alternative = altways.clean(json.loads(answer(option())))[0]
        result = service.alternative_approaches(self.body(action="apply", alternative=alternative))
        self.assertEqual(result["change"]["action"], "applied")

    def test_the_route_undoes(self):
        alternative = altways.clean(json.loads(answer(option())))[0]
        applied = service.alternative_approaches(self.body(action="apply", alternative=alternative))
        undone = service.alternative_approaches(dict(self.body(action="undo"), analysis=applied))
        self.assertEqual(undone["change"]["action"], "undone")

    def test_a_missing_requirement_id_is_refused(self):
        with self.assertRaises(ValueError):
            service.alternative_approaches({"analysis": self.analysis})

    def test_an_unknown_action_is_refused(self):
        with self.assertRaises(ValueError):
            service.alternative_approaches(self.body(action="delete"))

    def test_an_apply_without_an_approach_is_refused(self):
        with self.assertRaises(ValueError):
            service.alternative_approaches(self.body(action="apply"))


if __name__ == "__main__":
    unittest.main()
