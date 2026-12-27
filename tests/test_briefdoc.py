"""Improvement 3: the exported brief.

The document is built from an analysis the engine produced, so these tests hold
the promises the page makes to a client: every requirement has acceptance
criteria, the groups add up to the requirement count, the diff says what came
from the brief and what did not, and a shared link returns the same document.
"""
import base64
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api"))

import briefdoc  # noqa: E402
import service  # noqa: E402
import store  # noqa: E402

BRIEF = ("E-commerce website with user authentication, product listings, "
         "shopping cart and checkout.")


def analysis():
    return service.analyse_brief(BRIEF, allow_llm=False)


class DocumentTests(unittest.TestCase):
    def setUp(self):
        self.analysis = analysis()
        self.doc = briefdoc.build(self.analysis)

    def test_groups_add_up_to_the_requirement_count(self):
        total = self.doc["summary"]["requirements"]
        counted = sum(self.doc["scope"]["counts"].values())
        self.assertEqual(counted, total)
        self.assertEqual(total, len(self.analysis["project"]["requirements"]))

    def test_every_requirement_has_acceptance_criteria(self):
        for group in self.doc["scope"]["groups"]:
            for item in group["items"]:
                self.assertTrue(item["acceptance"], item["title"])
                self.assertLessEqual(len(item["acceptance"]), 4)

    def test_a_requirement_leads_with_the_work_its_title_names(self):
        items = {item["id"]: item for group in self.doc["scope"]["groups"] for item in group["items"]}
        seo = items["R11"]
        self.assertIn("title and description", " ".join(seo["acceptance"]).lower())

    def test_effort_range_matches_the_analysis(self):
        self.assertEqual(self.doc["summary"]["effort_low"], self.analysis["effort"]["low"])
        self.assertEqual(self.doc["summary"]["effort_high"], self.analysis["effort"]["high"])

    def test_questions_are_numbered_and_unique(self):
        numbers = [question["number"] for question in self.doc["questions"]]
        self.assertEqual(numbers, list(range(1, len(numbers) + 1)))
        texts = [question["question"].lower() for question in self.doc["questions"]]
        self.assertEqual(len(texts), len(set(texts)))

    def test_diff_without_a_baseline_splits_the_brief_from_the_additions(self):
        counts = self.doc["diff"]["counts"]
        metrics = self.analysis["metrics"]
        self.assertEqual(counts["from_brief"], metrics["confirmed"])
        self.assertEqual(counts["added"], metrics["missing"])
        self.assertEqual(counts["removed"], 0)

    def test_diff_against_a_baseline_reports_what_moved(self):
        before = [{"id": "R1", "title": "User authentication", "status": "missing"},
                  {"id": "R9", "title": "A requirement we dropped", "status": "confirmed"}]
        diff = briefdoc.build_diff(self.analysis["project"], before)
        kinds = {row["kind"] for row in diff["rows"]}
        self.assertIn("removed", kinds)
        self.assertIn("changed", kinds)
        removed = [row for row in diff["rows"] if row["kind"] == "removed"]
        self.assertEqual(removed[0]["title"], "A requirement we dropped")

    def test_markdown_carries_the_sections_a_client_reads(self):
        text = self.doc["markdown"]
        self.assertIn("# ", text)
        self.assertIn("Questions to answer", text)
        self.assertIn("What changed", text)
        self.assertIn("Done when", text)

    def test_a_project_of_one_requirement_still_builds(self):
        single = {"project": {"title": "One thing", "brief": "A brief.", "requirements": [
            {"id": "R1", "title": "A login page", "category": "Authentication", "status": "confirmed",
             "evidence": "A brief.", "assumptions": [], "depends_on": [],
             "work_items": [{"key": "auth_core", "label": "Sign-in", "hours": 18}],
             "effort": {"low": 18, "high": 24}}]},
            "fingerprint": "abc", "metrics": {}, "effort": {"low": 18, "high": 24}}
        doc = briefdoc.build(single)
        self.assertEqual(doc["summary"]["requirements"], 1)
        self.assertEqual(doc["summary"]["confirmed"], 1)

    def test_nothing_to_export_is_a_clear_error(self):
        with self.assertRaises(ValueError):
            briefdoc.build({"project": {"requirements": []}})


class WorkItemDistributionTests(unittest.TestCase):
    """A category's work items are a bundle, but a requirement is not the bundle."""

    def setUp(self):
        self.analysis = analysis()
        self.requirements = self.analysis["project"]["requirements"]

    def test_two_requirements_in_one_category_never_share_a_work_item(self):
        import engine
        groups = {}
        for req in self.requirements:
            groups.setdefault(req["category"], []).append(req)
        for category, group in groups.items():
            if len(group) < 2:
                continue
            seen = {}
            for req in group:
                for item in req["work_items"]:
                    self.assertNotIn(item["key"], seen,
                                     "%s is held by %s and %s" % (item["key"], seen.get(item["key"]), req["id"]))
                    seen[item["key"]] = req["id"]
            bundle = {item["key"] for item in engine.WORK_ITEMS.get(category, engine.WORK_ITEMS["Other"])}
            self.assertEqual(set(seen), bundle, "the category lost or gained work in %s" % category)

    def test_the_category_total_effort_does_not_move(self):
        import engine
        total = sum(int(req["effort"]["high"]) for req in self.requirements)
        bundle_total = 0
        categories = {req["category"] for req in self.requirements}
        for category in categories:
            items = engine.WORK_ITEMS.get(category, engine.WORK_ITEMS["Other"])
            bundle_total += sum(int(item["hours"]) for item in items) * 1.15
        self.assertLessEqual(total, bundle_total + len(self.requirements))

    def test_the_page_rows_differ_in_line_and_hours(self):
        # The five page-level requirements used to carry the same category bundle,
        # so every one of them showed 31-43 h and the same promise.
        doc = briefdoc.build(self.analysis)
        items = [item for group in doc["scope"]["groups"] for item in group["items"]]
        by_category = {}
        for item in items:
            by_category.setdefault(item["category"], []).append(item)
        category, rows = max(by_category.items(), key=lambda pair: len(pair[1]))
        self.assertGreaterEqual(len(rows), 2)
        self.assertEqual(len({(row["effort"]["low"], row["effort"]["high"]) for row in rows}),
                         len(rows), "two rows in %s share their hours" % category)
        self.assertEqual(len({row["acceptance"][0] for row in rows}), len(rows),
                         "two rows in %s share their first acceptance line" % category)


class ShortBriefTests(unittest.TestCase):
    """The client brief: the same analysis, as one or two pages a client reads."""

    def setUp(self):
        self.analysis = analysis()
        self.short = briefdoc.build_short(self.analysis)
        self.full = briefdoc.build(self.analysis)

    def test_the_short_brief_is_a_page_or_two(self):
        import render
        self.assertLessEqual(render.page_count(self.short), 2)
        self.assertGreaterEqual(render.page_count(self.short), 1)

    def test_the_full_document_is_still_whole(self):
        total = len(self.analysis["project"]["requirements"])
        counted = sum(self.full["scope"]["counts"].values())
        self.assertEqual(counted, total)
        self.assertNotEqual(self.full.get("variant"), "short")

    def test_it_carries_the_settled_requirements_first(self):
        confirmed = self.analysis["metrics"]["confirmed"]
        settled = [row for row in self.short["build"] if row["settled"]]
        self.assertEqual(len(settled), min(confirmed, briefdoc.SHORT_BUILD_LIMIT))
        for row in settled:
            self.assertTrue(row["title"])
            self.assertTrue(row["done_when"])

    def test_the_same_numbers_as_the_full_document(self):
        self.assertEqual(self.short["summary"]["requirements"], self.full["summary"]["requirements"])
        self.assertEqual(self.short["effort"]["low"], self.full["summary"]["effort_low"])
        self.assertEqual(self.short["effort"]["high"], self.full["summary"]["effort_high"])
        self.assertEqual(self.short["counts"], self.full["scope"]["counts"])

    def test_questions_are_capped_and_the_rest_are_counted(self):
        self.assertLessEqual(len(self.short["questions"]), briefdoc.SHORT_QUESTION_LIMIT)
        total = self.short["questions_total"]
        self.assertEqual(total, len(self.full["questions"]))
        self.assertEqual(self.short["more_questions"], total - len(self.short["questions"]))
        numbers = [question["number"] for question in self.short["questions"]]
        self.assertEqual(numbers, list(range(1, len(numbers) + 1)))

    def test_risks_are_the_worst_three(self):
        self.assertLessEqual(len(self.short["risks"]), briefdoc.SHORT_RISK_LIMIT)
        severities = [risk["severity"] for risk in self.short["risks"]]
        rank = [briefdoc.SEVERITY_RANK.get(severity, 1) for severity in severities]
        self.assertEqual(rank, sorted(rank))

    def test_a_brief_that_settles_nothing_still_reads(self):
        thin = service.analyse_brief("We want a website, and we will decide the details later.",
                                     allow_llm=False)
        short = briefdoc.build_short(thin)
        self.assertTrue(short["build"])
        self.assertEqual(short["build_label"], "What we propose to build")
        self.assertTrue(short["build_note"])

    def test_the_markdown_is_the_short_document(self):
        text = self.short["markdown"]
        self.assertIn("What we will build", text)
        self.assertIn("What we need from you", text)
        self.assertNotIn("What changed", text)

    def test_the_word_file_builds_from_the_short_document(self):
        import render
        self.assertTrue(render.docx_bytes(self.short).startswith(b"PK"))


class ShareTests(unittest.TestCase):
    def setUp(self):
        self.path = tempfile.mktemp(suffix=".db")
        self.previous = os.environ.get("BRIEFREADY_SQLITE")
        os.environ["BRIEFREADY_SQLITE"] = self.path
        os.environ.pop("DATABASE_URL", None)
        os.environ.pop("SUPABASE_DB_HOST", None)

    def tearDown(self):
        if self.previous is None:
            os.environ.pop("BRIEFREADY_SQLITE", None)
        else:
            os.environ["BRIEFREADY_SQLITE"] = self.previous
        if os.path.exists(self.path):
            os.remove(self.path)

    def test_a_shared_brief_comes_back_unchanged(self):
        shared = service.share_export({"analysis": analysis(), "prepared_for": "Priya"})
        self.assertTrue(shared["share_id"])
        self.assertEqual(shared["url_path"], "/s/" + shared["share_id"])
        loaded = service.load_export({"share_id": shared["share_id"]})
        self.assertEqual(loaded["document"]["summary"]["requirements"],
                         len(analysis()["project"]["requirements"]))
        self.assertEqual(loaded["document"]["prepared_for"], "Priya")

    def test_a_short_brief_survives_the_share_round_trip(self):
        shared = service.share_export({"analysis": analysis(), "variant": "short"})
        loaded = service.load_export({"share_id": shared["share_id"]})
        self.assertEqual(loaded["document"]["variant"], "short")
        self.assertTrue(loaded["document"]["build"])

    def test_the_version_is_chosen_by_the_caller(self):
        short = service.build_export({"analysis": analysis(), "variant": "short"})["document"]
        full = service.build_export({"analysis": analysis()})["document"]
        self.assertEqual(short["variant"], "short")
        self.assertEqual(full["variant"], "full")
        self.assertGreaterEqual(full["pages"], short["pages"])

    def test_an_unknown_version_is_a_clear_error(self):
        with self.assertRaises(ValueError):
            service.build_export({"analysis": analysis(), "variant": "medium"})

    def test_an_unknown_share_id_is_a_clear_error(self):
        with self.assertRaises(ValueError):
            service.load_export({"share_id": "doesnotexist"})

    def test_the_client_brief_downloads_as_a_pdf_and_a_word_file(self):
        # The short brief is a document with its own shape: it carries `build`,
        # not `scope`. A download from the sheet or from a share page sends that
        # document and nothing else, so the server has to typeset it as it is.
        short = service.build_export({"analysis": analysis(), "variant": "short"})["document"]
        self.assertFalse(short.get("scope"))
        for fmt, head in (("pdf", b"%PDF"), ("docx", b"PK")):
            reply = service.render_export({"format": fmt, "document": short})
            raw = base64.b64decode(reply["base64"])
            self.assertTrue(raw.startswith(head), fmt)
            self.assertEqual(reply["bytes"], len(raw))

    def test_the_full_document_downloads_from_its_own_body(self):
        full = service.build_export({"analysis": analysis()})["document"]
        reply = service.render_export({"format": "pdf", "document": full})
        self.assertTrue(base64.b64decode(reply["base64"]).startswith(b"%PDF"))

    def test_a_download_with_no_usable_document_still_asks_for_the_analysis(self):
        with self.assertRaises(ValueError):
            service.render_export({"format": "pdf", "document": {"title": "nothing to typeset"}})


if __name__ == "__main__":
    unittest.main()
