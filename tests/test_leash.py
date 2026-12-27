"""Improvement 1: the model on a leash.

These tests do not call a model. They hold the contract around it: the pinned
model list, the strict schema, the single repair attempt, the confidence floor,
and the audit rows that make "the model decided this" checkable.
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api"))

import engine  # noqa: E402
import leash  # noqa: E402
import service  # noqa: E402


def good_item(**overrides):
    item = {
        "title": "Payment gateway",
        "category": "Payments",
        "status": "confirmed",
        "confidence": 0.82,
        "evidence": "checkout",
        "assumptions": [],
    }
    item.update(overrides)
    return item


class PinnedModel(unittest.TestCase):
    def test_pinned_model_comes_first_and_the_rest_is_a_fixed_list(self):
        order = leash.model_order()
        self.assertEqual(order[0], leash.pinned_model())
        self.assertEqual(len(order), len(set(order)))
        for name in order:
            self.assertIn(name, leash.SUPPORTED_MODELS)

    def test_environment_pins_a_different_model(self):
        os.environ["GEMINI_MODEL"] = "gemini-2.5-flash"
        try:
            self.assertEqual(leash.model_order()[0], "gemini-2.5-flash")
        finally:
            os.environ.pop("GEMINI_MODEL", None)


class StrictSchema(unittest.TestCase):
    def test_a_good_response_has_no_problems(self):
        problems = leash.structure_problems({"requirements": [good_item()]}, engine.CATEGORIES)
        self.assertEqual(problems, [])

    def test_every_contract_violation_is_named(self):
        broken = {"requirements": [{"title": "", "category": "Not a category", "status": "maybe",
                                    "confidence": 1.7, "evidence": 5, "assumptions": {}}]}
        problems = leash.structure_problems(broken, engine.CATEGORIES)
        joined = " | ".join(problems)
        self.assertIn("empty title", joined)
        self.assertIn("not one of the allowed categories", joined)
        self.assertIn("must be confirmed, unclear or missing", joined)
        self.assertIn("outside 0 to 1", joined)
        self.assertIn("non-string evidence", joined)
        self.assertIn("not an array", joined)

    def test_missing_fields_are_named(self):
        problems = leash.structure_problems({"requirements": [{"title": "Only a title"}]}, engine.CATEGORIES)
        self.assertEqual(len(problems), 5)

    def test_an_empty_list_is_a_problem_not_an_answer(self):
        self.assertEqual(leash.structure_problems({"requirements": []}, engine.CATEGORIES), ["'requirements' was empty"])

    def test_the_repair_prompt_repeats_the_problems(self):
        prompt = leash.repair_prompt(["requirement 1 is missing 'evidence'"])
        self.assertIn("requirement 1 is missing 'evidence'", prompt)
        self.assertIn("return the corrected JSON", prompt)


class ConfidenceFloor(unittest.TestCase):
    def test_lines_below_the_floor_are_separated_not_dropped_silently(self):
        kept, low = leash.split_by_floor([good_item(), good_item(title="Vague", confidence=0.3)])
        self.assertEqual([item["title"] for item in kept], ["Payment gateway"])
        self.assertEqual([item["title"] for item in low], ["Vague"])

    def test_the_floor_is_configurable_and_clamped(self):
        os.environ["CONFIDENCE_FLOOR"] = "0.9"
        try:
            self.assertEqual(leash.confidence_floor(), 0.9)
            kept, low = leash.split_by_floor([good_item(confidence=0.82)])
            self.assertEqual((len(kept), len(low)), (0, 1))
        finally:
            os.environ.pop("CONFIDENCE_FLOOR", None)
        os.environ["CONFIDENCE_FLOOR"] = "5"
        try:
            self.assertEqual(leash.confidence_floor(), 0.95)
        finally:
            os.environ.pop("CONFIDENCE_FLOOR", None)

    def test_a_non_numeric_confidence_counts_as_untrusted(self):
        kept, low = leash.split_by_floor([good_item(confidence="high")])
        self.assertEqual((len(kept), len(low)), (0, 1))


class Audit(unittest.TestCase):
    def test_rows_are_recorded_and_summarised(self):
        before = leash.summary()
        leash.record("ok", model="m", requirements_out=4, low_confidence=0)
        leash.record("repaired", model="m", requirements_out=4, low_confidence=1, repaired=True)
        leash.record("refused", detail="timeout")
        after = leash.summary()
        self.assertEqual(after["calls"], before["calls"] + 3)
        self.assertEqual(after["repaired"], before["repaired"] + 1)
        self.assertEqual(after["refused"], before["refused"] + 1)
        self.assertEqual(after["low_confidence_lines"], before["low_confidence_lines"] + 1)


class FloorInThePipeline(unittest.TestCase):
    """The floor is enforced where it matters: in the extraction path."""

    def setUp(self):
        self._providers = service.providers.providers
        self._extract = service.providers.extract

    def tearDown(self):
        service.providers.providers = self._providers
        service.providers.extract = self._extract

    def test_a_doubtful_model_answer_falls_back_to_the_rules(self):
        service.providers.providers = lambda: [{"id": "gemini#1", "kind": "gemini", "key": "k"}]
        service.providers.extract = lambda brief, **kwargs: {
            "requirements": [good_item(confidence=0.2)],
            "provider": "gemini#1",
            "model": "pinned",
            "shifted": False,
        }
        requirements, info = service._extract(service.EXAMPLE_BRIEF, allow_llm=True)
        self.assertEqual(info["name"], "rules")
        self.assertTrue(requirements)

    def test_the_surviving_lines_are_attributed_to_the_model(self):
        service.providers.providers = lambda: [{"id": "gemini#1", "kind": "gemini", "key": "k"}]
        service.providers.extract = lambda brief, **kwargs: {
            "requirements": [good_item()],
            "provider": "gemini#1",
            "model": "pinned",
            "shifted": False,
        }
        requirements, info = service._extract(service.EXAMPLE_BRIEF, allow_llm=True)
        self.assertEqual(info["name"], "ai")
        self.assertEqual(info["low_confidence"], 0)

    def test_every_requirement_says_who_read_it(self):
        analysis = service.analyse_brief(service.EXAMPLE_BRIEF, allow_llm=False)
        for requirement in analysis["project"]["requirements"]:
            provenance = requirement["provenance"]
            self.assertIn(provenance["reader"], ("model", "rules"))
            self.assertIn("title", provenance["reader_fields"])
            self.assertIn("effort", provenance["engine_fields"])
            self.assertNotIn("model_name", provenance)


if __name__ == "__main__":
    unittest.main()
