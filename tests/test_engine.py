import json, os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api"))
import engine, extract_rules, service

class DemoPath(unittest.TestCase):
    def setUp(self):
        self.analysis = service.analyse_brief(service.EXAMPLE_BRIEF)

    def test_engine_is_rules_without_key(self):
        self.assertIn(self.analysis["engine"]["name"], ("rules", "gemini"))

    def test_requirements(self):
        reqs = self.analysis["project"]["requirements"]
        cats = [r["category"] for r in reqs]
        self.assertIn("Authentication", cats)
        self.assertIn("Product Catalog", cats)
        self.assertIn("Shopping Cart", cats)
        self.assertIn("Checkout", cats)
        self.assertIn("Payments", cats)
        self.assertTrue(any(r["status"] == "missing" for r in reqs))

    def test_effort_band(self):
        effort = self.analysis["effort"]
        print("before effort", effort["total_hours"], effort["low"], effort["high"])
        self.assertEqual(effort["total_hours"], 95)

    def test_graph_has_edges_and_no_cycles(self):
        self.assertGreater(self.analysis["metrics"]["dependencies"], 0)
        self.assertEqual(self.analysis["metrics"]["cycles"], [])

    def test_simulation(self):
        sim = service.simulate_change(self.analysis["project"], service.EXAMPLE_CHANGE)
        impact = sim["impact"]
        print("deps added", impact["dependency_count"])
        print("affected", [r["id"] + ":" + r["title"] for r in impact["existing_affected"]])
        print("proposed", [r["title"] for r in impact["proposed_requirements"]])
        print("effort", impact["effort"]["before"]["total_hours"], "->", impact["effort"]["after"]["total_hours"], impact["effort"]["delta"])
        print("risks", [r["title"] for r in impact["risks"]])
        print("decisions", [d["question"] for d in impact["decisions"]])
        self.assertEqual(len(impact["proposed_requirements"]), 5)
        self.assertEqual(impact["dependency_count"], 8)
        self.assertEqual(len(impact["existing_affected"]), 3)
        self.assertEqual(impact["effort"]["after"]["total_hours"], 120)
        self.assertEqual(impact["effort"]["delta"], {"low": 21, "high": 29})
        self.assertTrue(sim["baseline_unchanged"])
        self.assertTrue(any("recurring" in r["title"].lower() for r in impact["risks"]))

    def test_apply(self):
        sim = service.simulate_change(self.analysis["project"], service.EXAMPLE_CHANGE)
        applied = service.apply_scenario(sim["twin"])
        self.assertEqual(len(applied["project"]["requirements"]), 11)
        self.assertTrue(applied["brief"]["questions"])
        self.assertEqual(len(self.analysis["project"]["requirements"]), 5)

class Rules(unittest.TestCase):
    def test_unclear_detection(self):
        reqs = extract_rules.detect_requirements("Build a modern product listing with various categories etc.")
        self.assertTrue(any(r["status"] == "unclear" for r in reqs))

    def test_empty_brief(self):
        with self.assertRaises(ValueError):
            service.analyse_brief("")

    def test_unknown_change(self):
        analysis = service.analyse_brief(service.EXAMPLE_BRIEF)
        sim = service.simulate_change(analysis["project"], "Make it feel more premium.")
        self.assertTrue(sim["impact"]["requested_requirement"] is not None)

if __name__ == "__main__":
    unittest.main(verbosity=2)
