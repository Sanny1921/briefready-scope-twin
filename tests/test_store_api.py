"""The project, scenario and compare service functions, over the SQLite store."""
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api"))

import service  # noqa: E402
import store  # noqa: E402

OWNER = {"owner_token": "a-browser-token-1234"}


class StoreAPI(unittest.TestCase):
    def setUp(self):
        self.path = tempfile.mktemp(suffix=".db")
        os.environ["BRIEFREADY_SQLITE"] = self.path
        os.environ.pop("DATABASE_URL", None)
        self.analysis = service.analyse_brief(service.EXAMPLE_BRIEF, allow_llm=False)

    def tearDown(self):
        os.environ.pop("BRIEFREADY_SQLITE", None)
        if os.path.exists(self.path):
            os.remove(self.path)

    def test_saving_needs_a_brief(self):
        with self.assertRaises(ValueError):
            service.save_project({"analysis": {}, **OWNER})

    def test_saving_needs_a_token(self):
        with self.assertRaises(ValueError):
            service.save_project({"analysis": self.analysis, "owner_token": "x"})

    def test_save_then_list_returns_the_project(self):
        saved = service.save_project({"analysis": self.analysis, **OWNER})
        listed = service.list_projects(OWNER)["projects"]
        self.assertEqual(listed[0]["id"], saved["project_id"])
        self.assertEqual(listed[0]["requirements"], self.analysis["metrics"]["total"])
        self.assertEqual(listed[0]["title"], self.analysis["project"]["title"])

    def test_two_scenarios_compare_on_links_and_effort(self):
        saved = service.save_project({"analysis": self.analysis, **OWNER})
        first = service.simulate_change(self.analysis["project"], service.EXAMPLE_CHANGE)
        second = service.simulate_change(self.analysis["project"], "Add a customer reviews section with moderation.")
        ids = []
        for name, change, sim in (("Subscriptions", service.EXAMPLE_CHANGE, first),
                                  ("Reviews", "Add a customer reviews section with moderation.", second)):
            ids.append(service.save_scenario({
                "project_id": saved["project_id"], "name": name, "change_text": change,
                "snapshot": sim["twin"], "impact": sim["impact"],
                "baseline_fingerprint": self.analysis["fingerprint"],
            })["scenario_id"])
        rows = service.compare_scenarios({"scenario_ids": ids})["rows"]
        self.assertEqual([row["name"] for row in rows], ["Subscriptions", "Reviews"])
        self.assertGreater(rows[0]["dependency_count"], rows[1]["dependency_count"])
        self.assertIn("low", rows[0]["delta"])

    def test_compare_needs_two_to_four(self):
        with self.assertRaises(ValueError):
            service.compare_scenarios({"scenario_ids": ["only-one"]})

    def test_deleting_a_scenario_removes_it_from_the_list(self):
        saved = service.save_project({"analysis": self.analysis, **OWNER})
        sim = service.simulate_change(self.analysis["project"], service.EXAMPLE_CHANGE)
        scenario = service.save_scenario({
            "project_id": saved["project_id"], "name": "One", "change_text": service.EXAMPLE_CHANGE,
            "snapshot": sim["twin"], "impact": sim["impact"], "baseline_fingerprint": self.analysis["fingerprint"],
        })
        self.assertTrue(service.delete_scenario({"scenario_id": scenario["scenario_id"]})["deleted"])
        self.assertEqual(service.list_scenarios({"project_id": saved["project_id"]})["scenarios"], [])

    def test_promoting_marks_the_scenario(self):
        saved = service.save_project({"analysis": self.analysis, **OWNER})
        sim = service.simulate_change(self.analysis["project"], service.EXAMPLE_CHANGE)
        scenario = service.save_scenario({
            "project_id": saved["project_id"], "name": "One", "change_text": service.EXAMPLE_CHANGE,
            "snapshot": sim["twin"], "impact": sim["impact"], "baseline_fingerprint": self.analysis["fingerprint"],
        })
        result = service.promote_scenario({"scenario_id": scenario["scenario_id"]})
        self.assertEqual(result["project_id"], saved["project_id"])
        self.assertIsNotNone(service.list_scenarios({"project_id": saved["project_id"]})["scenarios"][0]["promoted_at"])

    def test_decisions_are_stored_against_a_fingerprint(self):
        saved = service.save_project({"analysis": self.analysis, **OWNER})
        written = service.save_decisions({
            "project_id": saved["project_id"], "fingerprint": self.analysis["fingerprint"],
            "decisions": [{"requirement_id": "R2", "kind": "out", "title_snapshot": "Reviews", "status_snapshot": "missing"}],
        })
        self.assertEqual(written["written"], 1)


if __name__ == "__main__":
    unittest.main()
