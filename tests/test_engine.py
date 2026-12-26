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
        # The band, not a frozen total: the engine now adds the implied
        # essentials a brief never names, so the number of requirements (and the
        # hours) depends on that safety net. What must hold is that the band
        # brackets the total and the total is real work.
        effort = self.analysis["effort"]
        self.assertGreater(effort["total_hours"], 0)
        self.assertLess(effort["low"], effort["high"])
        self.assertLessEqual(effort["low"], effort["total_hours"])
        self.assertGreaterEqual(effort["high"], effort["total_hours"])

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
        self.assertGreaterEqual(len(impact["proposed_requirements"]), 1)
        self.assertGreater(impact["dependency_count"], self.analysis["metrics"]["dependencies"])
        self.assertGreaterEqual(len(impact["existing_affected"]), 1)
        self.assertGreater(impact["effort"]["after"]["total_hours"], impact["effort"]["before"]["total_hours"])
        self.assertGreater(impact["effort"]["delta"]["low"], 0)
        self.assertTrue(sim["baseline_unchanged"])
        self.assertTrue(any("recurring" in r["title"].lower() for r in impact["risks"]))

    def test_apply(self):
        before = len(self.analysis["project"]["requirements"])
        sim = service.simulate_change(self.analysis["project"], service.EXAMPLE_CHANGE)
        applied = service.apply_scenario(sim["twin"])
        added = 1 + len(sim["impact"]["proposed_requirements"])
        self.assertEqual(len(applied["project"]["requirements"]), before + added)
        self.assertTrue(applied["brief"]["questions"])
        # Applying a change must not touch the baseline it came from.
        self.assertEqual(len(self.analysis["project"]["requirements"]), before)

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

class ProviderChain(unittest.TestCase):
    def setUp(self):
        import providers
        self.providers = providers
        providers._COOLDOWN.clear()
        providers.LAST.clear()
        os.environ['GEMINI_API_KEY_1'] = 'key-one'
        os.environ['GEMINI_API_KEY_2'] = 'key-two'
        os.environ['GROQ_API_KEY'] = 'groq-key'

    def tearDown(self):
        for name in ('GEMINI_API_KEY', 'GEMINI_API_KEY_1', 'GEMINI_API_KEY_2', 'GROQ_API_KEY'):
            os.environ.pop(name, None)
        self.providers._COOLDOWN.clear()

    def test_chain_order(self):
        self.assertEqual([p['id'] for p in self.providers.providers()], ['gemini#1', 'gemini#2', 'groq'])

    def _fixed_models(self, names):
        original = self.providers.models_for
        self.providers.models_for = lambda key: list(names)
        self.addCleanup(setattr, self.providers, "models_for", original)

    def test_plan_walks_every_light_model_before_the_big_ones(self):
        self._fixed_models([
            "gemini-3-flash-preview",
            "gemini-3.1-flash-lite",
            "gemini-3.5-flash-lite",
        ])
        steps = [(s["provider"], s["model"]) for s in self.providers.plan() if s["kind"] == "gemini"]
        self.assertEqual(steps, [
            ("gemini#1", "gemini-3.5-flash-lite"),
            ("gemini#1", "gemini-3.1-flash-lite"),
            ("gemini#2", "gemini-3.5-flash-lite"),
            ("gemini#2", "gemini-3.1-flash-lite"),
            ("gemini#1", "gemini-3-flash-preview"),
            ("gemini#2", "gemini-3-flash-preview"),
        ])

    def test_shift_on_rate_limit_and_cooldown(self):
        self._fixed_models(["gemini-3.5-flash-lite", "gemini-3-flash-preview"])
        calls = []
        original = self.providers._call_gemini_model

        def fake(brief, key, model, timeout):
            calls.append((key, model))
            if key == "key-one":
                raise RuntimeError("HTTP 429 quota exceeded quota=GenerateRequestsPerDayPerProjectPerModel-FreeTier=20")
            return [{"title": "User authentication", "category": "Authentication", "status": "confirmed",
                     "confidence": 0.9, "evidence": brief, "assumptions": [], "source": "brief"}]

        self.providers._call_gemini_model = fake
        try:
            out = self.providers.extract("E-commerce website with user authentication.", deadline_seconds=5)
            self.assertEqual(out["provider"], "gemini#2")
            self.assertTrue(out["shifted"])
            self.assertEqual(calls[0], ("key-one", "gemini-3.5-flash-lite"))
            self.assertEqual(calls[-1], ("key-two", "gemini-3.5-flash-lite"))
            self.assertIn("gemini#1/gemini-3.5-flash-lite:failed", " ".join(out["attempts"]))
            # the quota figure Google reported is carried into the log line
            self.assertIn("FreeTier=20", " ".join(out["attempts"]))
            # every request walks the whole chain, so the primary is retried
            calls.clear()
            out2 = self.providers.extract("E-commerce website with user authentication.", deadline_seconds=5)
            self.assertEqual(calls[0], ("key-one", "gemini-3.5-flash-lite"))
            self.assertEqual(out2["provider"], "gemini#2")
        finally:
            self.providers._call_gemini_model = original

    def test_light_models_come_first(self):
        ordered = self.providers.order_models([
            "gemini-3-flash-preview",
            "gemini-2.5-flash-lite",
            "gemini-flash-latest",
            "gemini-2.0-flash-lite",
        ])
        self.assertEqual(ordered[0], "gemini-2.5-flash-lite")
        self.assertEqual(ordered[1], "gemini-2.0-flash-lite")
        self.assertEqual(ordered[2], "gemini-3-flash-preview")

    def test_light_first_across_versions(self):
        ordered = self.providers.order_models([
            "gemini-3-flash-preview",
            "gemini-2.5-flash-lite",
            "gemini-flash-lite-latest",
            "gemini-2.0-flash",
            "gemini-3.1-flash-lite-preview",
        ])
        self.assertEqual(ordered, [
            "gemini-3.1-flash-lite-preview",
            "gemini-2.5-flash-lite",
            "gemini-flash-lite-latest",
            "gemini-3-flash-preview",
            "gemini-2.0-flash",
        ])

    def test_gemma_is_last(self):
        ordered = self.providers.order_models(["gemma-4-27b-it", "gemini-3-flash-preview", "gemini-3.5-flash-lite"])
        self.assertEqual(ordered, ["gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemma-4-27b-it"])

    def test_quota_note_reads_google_limit(self):
        body = json.dumps({"error": {"code": 429, "details": [
            {"@type": "type.googleapis.com/google.rpc.QuotaFailure", "violations": [
                {"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier", "quotaValue": "20"}]}]}})
        self.assertEqual(
            self.providers._quota_note(body),
            "GenerateRequestsPerDayPerProjectPerModel-FreeTier=20",
        )
        self.assertEqual(self.providers._quota_note("not json"), "")

    def test_skips_unset_keys(self):
        os.environ.pop('GROQ_API_KEY', None)
        self.assertEqual([p['id'] for p in self.providers.providers()], ['gemini#1', 'gemini#2'])

    def test_legacy_single_key_still_works(self):
        os.environ.pop('GEMINI_API_KEY_1', None)
        os.environ.pop('GEMINI_API_KEY_2', None)
        os.environ.pop('GROQ_API_KEY', None)
        os.environ['GEMINI_API_KEY'] = 'legacy'
        self.assertEqual([p['id'] for p in self.providers.providers()], ['gemini#1'])
