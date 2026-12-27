"""Improvement 2: the store, exercised on the SQLite backend.

The Postgres backend shares every statement through the same class, so these
tests hold the behaviour; the live project is checked separately with a real
connection.
"""
import os
from unittest import mock
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api"))

import store  # noqa: E402


def analysis(fp="fp1", total=4):
    return {
        "project": {"title": "Yoga site", "brief": "A brief.", "engine": "rules", "requirements": [{"id": "R1"}]},
        "fingerprint": fp,
        "metrics": {"total": total},
        "effort": {"low": 10, "high": 20},
        "engine": {"name": "rules"},
    }


class StoreBehaviour(unittest.TestCase):
    def setUp(self):
        self.path = tempfile.mktemp(suffix=".db")
        self.store = store.SQLiteStore(self.path)

    def tearDown(self):
        if os.path.exists(self.path):
            os.remove(self.path)

    def test_saving_the_same_project_twice_does_not_duplicate(self):
        first = self.store.save_project("tok", analysis())
        second = self.store.save_project("tok", analysis())
        self.assertEqual(first["project_id"], second["project_id"])
        self.assertTrue(second["existed"])
        self.assertEqual(len(self.store.list_projects("tok")), 1)

    def test_projects_are_per_owner(self):
        self.store.save_project("tok-a", analysis())
        self.assertEqual(len(self.store.list_projects("tok-b")), 0)

    def test_a_scenario_keeps_its_own_numbers(self):
        project = self.store.save_project("tok", analysis())
        self.store.save_scenario(project["project_id"], "Add payments", "add payments",
                                 {"requirements": [1, 2], "engine": "rules"},
                                 {"dependency_count": 3, "effort": {"delta": {"low": 1, "high": 2}}, "risks": [1]},
                                 "fp1")
        rows = self.store.list_scenarios(project["project_id"])
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["dependency_count"], 3)
        self.assertEqual(rows[0]["requirements_after"], 2)
        self.assertEqual(rows[0]["risks"], 1)

    def test_deleting_a_scenario_removes_it(self):
        project = self.store.save_project("tok", analysis())
        scenario = self.store.save_scenario(project["project_id"], "s", "c", {"requirements": []}, {"dependency_count": 0, "effort": {"delta": {}}, "risks": []}, "fp1")
        self.assertTrue(self.store.delete_scenario(scenario["scenario_id"]))
        self.assertEqual(self.store.list_scenarios(project["project_id"]), [])

    def test_promoting_a_scenario_marks_it_and_touches_the_project(self):
        project = self.store.save_project("tok", analysis())
        scenario = self.store.save_scenario(project["project_id"], "s", "c", {"requirements": [1], "engine": "rules"}, {"dependency_count": 0, "effort": {"delta": {}}, "risks": []}, "fp1")
        result = self.store.promote_scenario(scenario["scenario_id"])
        self.assertIsNotNone(result)
        self.assertIsNotNone(self.store.list_scenarios(project["project_id"])[0]["promoted_at"])

    def test_decisions_round_trip_per_fingerprint(self):
        project = self.store.save_project("tok", analysis())
        written = self.store.save_decisions(project["project_id"], "fp1", [
            {"requirement_id": "R4", "kind": "asked", "title_snapshot": "Home page", "status_snapshot": "missing"},
        ])
        self.assertEqual(written, 1)
        rows = self.store.load_decisions(project["project_id"], "fp1")
        self.assertEqual(rows[0]["requirement_id"], "R4")
        self.assertEqual(self.store.load_decisions(project["project_id"], "fp2"), [])

    def test_backend_falls_back_to_sqlite_without_a_connection_string(self):
        saved = os.environ.pop("DATABASE_URL", None)
        try:
            self.assertEqual(store.backend().kind, "sqlite")
        finally:
            if saved is not None:
                os.environ["DATABASE_URL"] = saved

    def test_a_connection_string_selects_postgres(self):
        os.environ["DATABASE_URL"] = "postgresql://u:p@h:6543/postgres"
        try:
            # choosing the backend must not need a reachable database: the schema
            # check runs on first use, so a machine with no network still passes
            with mock.patch.object(store.PostgresStore, "_ensure_schema", lambda self: None):
                self.assertEqual(store.backend().kind, "postgres")
            self.assertTrue(store.describe()["hosted"])
        finally:
            os.environ.pop("DATABASE_URL", None)


if __name__ == "__main__":
    unittest.main()
