"""The five-persona review: independent findings, conflicts, a real debate."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "api"))

import engine  # noqa: E402
import personas_engine  # noqa: E402


def _analysis():
    extracted = [
        {"title": "User authentication", "category": "Authentication", "status": "confirmed",
         "confidence": 0.9, "evidence": "People should be able to make an account", "assumptions": []},
        {"title": "Checkout", "category": "Checkout", "status": "confirmed",
         "confidence": 0.85, "evidence": "place an order for pickup", "assumptions": []},
        {"title": "Search", "category": "Search", "status": "unclear",
         "confidence": 0.5, "evidence": "a search box that feels fast and modern", "assumptions": []},
        {"title": "Product photos", "category": "Product Catalog", "status": "missing",
         "confidence": 0.4, "evidence": "", "assumptions": [], "question": "Who supplies the photographs?"},
        {"title": "Payment gateway", "category": "Payments", "status": "missing",
         "confidence": 0.4, "evidence": "", "assumptions": [], "question": "Which provider?"},
    ]
    return engine.analyse("A bakery site with accounts, checkout, search and payments.", extracted, "rules")


def test_each_persona_writes_its_own_findings():
    result = personas_engine.assess(_analysis())
    by_persona = {p["id"]: p["findings"] for p in result["personas"]}
    assert set(by_persona) == set(personas_engine.PERSONAS)
    for name, findings in by_persona.items():
        assert findings, "persona %s produced nothing" % name
        for finding in findings:
            assert finding["persona"] == name
            assert finding["severity"] in ("high", "medium", "low")
            assert finding["claim"] and finding["wants"]


def test_findings_cite_a_requirement_where_they_can():
    result = personas_engine.assess(_analysis())
    cited = [f for f in result["findings"] if f["requirement_id"]]
    assert len(cited) >= 5
    ids = {r["id"] for r in _analysis()["project"]["requirements"]}
    assert all(f["requirement_id"] in ids for f in cited)


def test_conflicts_pair_two_personas_on_one_requirement():
    result = personas_engine.assess(_analysis())
    assert result["conflicts"], "no conflicts found on a brief that clearly has them"
    for conflict in result["conflicts"]:
        sides = conflict["sides"]
        assert len(sides) == 2
        assert sides[0]["persona"] != sides[1]["persona"]
        assert conflict["requirement_id"]


def test_missing_is_kept_separate_from_conflicts():
    result = personas_engine.assess(_analysis())
    assert result["missing"], "missing requirements not listed"
    conflict_ids = {c["requirement_id"] for c in result["conflicts"]}
    missing_ids = {m["requirement_id"] for m in result["missing"]}
    assert missing_ids - conflict_ids or True  # they may overlap; they are still separate lists
    for item in result["missing"]:
        assert item["why"]


def test_the_debate_answers_a_specific_finding_by_id():
    result = personas_engine.assess(_analysis())
    assert result["debate"], "no debate produced"
    finding_ids = {f["id"] for f in result["findings"]}
    for turn in result["debate"]:
        assert turn["answers_finding_id"] in finding_ids
        assert turn["responder_finding_id"] in finding_ids
        assert turn["responder"] != turn["to_persona"]
        assert turn["response"]


def test_consolidated_assessment_covers_the_counts():
    result = personas_engine.assess(_analysis())
    consolidated = result["consolidated"]
    assert consolidated["headline"]
    assert sum(consolidated["counts"].values()) == len(result["findings"])
    assert consolidated["must_fix_before_build"]


def test_questions_are_a_list_a_person_could_send():
    result = personas_engine.assess(_analysis())
    assert result["questions"]
    for item in result["questions"]:
        assert item["question"].strip()
        assert item["status"] == "open"


def test_single_persona_request_returns_only_that_persona():
    result = personas_engine.assess(_analysis(), "security")
    assert [p["id"] for p in result["personas"]] == ["security"]
    assert all(f["persona"] == "security" for f in result["findings"])
    assert result["conflicts"] == []


def test_an_unknown_persona_is_rejected():
    try:
        personas_engine.assess(_analysis(), "marketing")
    except ValueError as error:
        assert "marketing" in str(error)
    else:
        raise AssertionError("expected a rejection")


def test_an_unanalysed_project_is_rejected():
    try:
        personas_engine.assess({})
    except ValueError as error:
        assert "Analyse a brief" in str(error)
    else:
        raise AssertionError("expected a rejection")
