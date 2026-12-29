"""The team simulator: who does what, when it finishes, and what breaks it.

Every number here is derived from the effort engine's work items and the
dependency graph, so these tests are arithmetic tests: the same scope and the
same team must give the same calendar, a dependency must never be broken, and a
task nobody can do must be reported instead of being handed to a warm body.
"""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api"))

import engine  # noqa: E402
import service  # noqa: E402
import teamplan  # noqa: E402

BRIEF = (
    "We run a small bakery in Pune and we need a website. Customers should be able to see our cakes "
    "and pastries, add them to a basket and place an order for pickup. People should be able to make "
    "an account and see their past orders. We want a search box that feels fast and modern, though we "
    "can decide how it should work later. We also want a page about the bakery and a contact form."
)

START = "2026-12-30"  # a Wednesday, so a weekend is crossed by any real schedule


def slim(analysis):
    """What the screen sends: the project's requirements, work items included."""
    keys = ("id", "title", "category", "status", "depends_on", "work_items")
    return [{key: requirement[key] for key in keys} for requirement in analysis["project"]["requirements"]]


class TeamPlanTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.analysis = service.analyse_brief(BRIEF, allow_llm=False)
        cls.requirements = slim(cls.analysis)
        cls.body = {"requirements": cls.requirements, "start_date": START}
        cls.presets = teamplan.presets(cls.body, engine)["configurations"]
        cls.two = teamplan.plan(dict(cls.body, team=cls.presets[1]["team"]), engine)

    def test_tasks_are_the_effort_engine_lines(self):
        """Every work item once, at its own hours: the sum is the effort total."""
        schedule = self.two["schedule"]
        effort = engine.compute_effort(self.requirements)
        self.assertEqual(len(schedule["tasks"]), len(effort["lines"]))
        self.assertEqual(schedule["hours"], effort["total_hours"])
        self.assertEqual(self.two["scope"]["hours"], effort["total_hours"])
        keys = [task["key"] for task in schedule["tasks"]]
        self.assertEqual(sorted(keys), sorted(line["key"] for line in effort["lines"]))

    def test_a_dependency_never_starts_before_what_it_needs(self):
        schedule = self.two["schedule"]
        finished = {task["key"]: task["finish_day"] for task in schedule["tasks"]}
        for task in schedule["tasks"]:
            for dependency in task["depends_on"]:
                self.assertGreaterEqual(
                    task["start_day"] + 1e-6,
                    finished[dependency],
                    "%s starts before %s finishes" % (task["key"], dependency),
                )

    def test_the_same_inputs_give_the_same_calendar(self):
        again = teamplan.plan(dict(self.body, team=self.presets[1]["team"]), engine)
        self.assertEqual(json.dumps(self.two, sort_keys=True), json.dumps(again, sort_keys=True))

    def test_weekends_are_not_worked(self):
        schedule = self.two["schedule"]
        for task in schedule["tasks"]:
            for key in ("start_date", "end_date"):
                weekday = __import__("datetime").date.fromisoformat(task[key]).weekday()
                self.assertLess(weekday, 5, "%s falls on a weekend" % task[key])

    def test_a_gap_in_skills_is_reported_not_covered_up(self):
        """A team with no back end leaves the back end unscheduled, and says so."""
        team = [{"id": "D1", "name": "Ana", "level": "senior", "hours_per_week": 40, "skills": ["frontend"]}]
        result = teamplan.plan(dict(self.body, team=team), engine)
        schedule = result["schedule"]
        self.assertFalse(schedule["complete"])
        self.assertTrue(schedule["unassigned"])
        unscheduled = {item["discipline"] for item in schedule["unassigned"]}
        self.assertIn("backend", unscheduled)
        # Only the disciplines that team cannot cover: nothing front end is left out.
        self.assertTrue(unscheduled <= {"backend", "content", "data"}, unscheduled)
        self.assertTrue(any("nobody on this team covers" in item["reason"] for item in schedule["unassigned"]))
        # The dependent work is blocked rather than quietly scheduled.
        self.assertTrue(schedule["blocked"])
        titles = " ".join(item["title"] for item in schedule["bottlenecks"])
        self.assertIn("nobody who can do it", titles)

    def test_a_whole_project_absence_removes_that_skill(self):
        """The only back end developer gone is back end work with nobody on it."""
        team = [
            {"id": "D1", "name": "Ana", "level": "senior", "hours_per_week": 40, "skills": ["backend", "data", "devops"]},
            {"id": "D2", "name": "Bo", "level": "mid", "hours_per_week": 40, "skills": ["frontend", "content"]},
        ]
        result = teamplan.plan(dict(self.body, team=team, away={"dev_id": "D1", "whole_project": True}), engine)
        away = result["away"]
        self.assertIsNotNone(away)
        self.assertFalse(away["schedule"]["complete"])
        self.assertTrue(away["schedule"]["unassigned"])

    def test_a_team_that_overlaps_absorbs_an_absence(self):
        """A lead who covers everything gone is a later date, not a hole."""
        team = self.presets[2]["team"]
        result = teamplan.plan(dict(self.body, team=team, away={"dev_id": team[0]["id"], "whole_project": True}), engine)
        after = result["away"]["schedule"]
        self.assertTrue(after["complete"])
        self.assertEqual(after["unassigned"], [])
        self.assertGreater(after["working_days"], result["schedule"]["working_days"])

    def test_a_short_absence_moves_the_date_and_never_overlaps(self):
        team = self.presets[1]["team"]
        window = {"dev_id": team[0]["id"], "from_day": 2, "days": 5}
        result = teamplan.plan(dict(self.body, team=team, away=window), engine)
        after = result["away"]["schedule"]
        self.assertTrue(after["complete"])
        self.assertGreaterEqual(after["working_days"], result["schedule"]["working_days"])
        self.assertEqual(result["away"]["delta_days"], after["working_days"] - result["schedule"]["working_days"])
        for task in after["tasks"]:
            if task["who"] != team[0]["id"]:
                continue
            overlap = task["start_day"] < 2 + 5 and task["finish_day"] > 2
            self.assertFalse(overlap, "%s runs through the absence" % task["key"])

    def test_one_developer_is_slower_than_four(self):
        rows = teamplan.compare(
            dict(self.body, configurations=[{"name": c["name"], "team": c["team"]} for c in self.presets]),
            engine,
        )["rows"]
        one = next(row for row in rows if row["size"] == 1)
        four = next(row for row in rows if row["size"] == 4)
        self.assertGreater(one["working_days"], four["working_days"])
        self.assertTrue(any(row["fastest"] for row in rows))
        self.assertEqual(len(rows), 4)

    def test_a_preset_covers_its_own_scope(self):
        for config in self.presets:
            result = teamplan.plan(dict(self.body, team=config["team"]), engine)
            self.assertTrue(result["schedule"]["complete"], "%s cannot cover the scope" % config["name"])

    def test_no_scope_is_a_sentence_not_a_guess(self):
        with self.assertRaises(ValueError):
            teamplan.plan({"requirements": [], "team": self.presets[0]["team"]}, engine)
        with self.assertRaises(ValueError):
            teamplan.plan(dict(self.body, team=[]), engine)

    def test_hours_per_week_changes_the_calendar(self):
        """Part time is slower on the same work, and the plan says by how much."""
        team = [dict(member) for member in self.presets[1]["team"]]
        full = teamplan.plan(dict(self.body, team=team), engine)["schedule"]["working_days"]
        part = [dict(member, hours_per_week=20) for member in team]
        half = teamplan.plan(dict(self.body, team=part), engine)["schedule"]["working_days"]
        self.assertGreater(half, full)


if __name__ == "__main__":
    unittest.main()
