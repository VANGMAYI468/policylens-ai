"""Stage 6A.3 regression tests for general claim_verifier fixes and generalization overview API."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import create_app
from app.services.claim_verifier import verify_claim_grounding_detailed


def test_percent_unit_boundary_allows_exact_and_rejects_mismatch() -> None:
    evidence = [
        "Primary caregivers receive 18 weeks of paid leave at 100% base salary.",
        "Subsequent accidental damage incidents incur a 25% employee co-pay capped at $300.",
    ]
    ok_res = verify_claim_grounding_detailed(
        "Primary caregivers receive 18 weeks at 100% base salary.",
        "How much parental leave do primary caregivers receive?",
        evidence,
    )
    assert ok_res.passed, f"Expected 100% to pass, got {ok_res}"

    ok_copay = verify_claim_grounding_detailed(
        "Subsequent incidents incur a 25% co-pay capped at $300.",
        "What is the accidental damage co-pay?",
        evidence,
    )
    assert ok_copay.passed, f"Expected 25% to pass, got {ok_copay}"

    bad_pct = verify_claim_grounding_detailed(
        "Subsequent incidents incur a 20% co-pay capped at $300.",
        "What is the accidental damage co-pay?",
        evidence,
    )
    assert not bad_pct.passed


def test_decimal_multiplier_allows_exact_and_rejects_mismatch() -> None:
    evidence = [
        "Non-exempt hourly employees working on a fixed observance earn 2.0x holiday premium pay."
    ]
    ok_res = verify_claim_grounding_detailed(
        "Non-exempt hourly employees earn 2.0x holiday premium pay.",
        "What is the holiday premium pay rate?",
        evidence,
    )
    assert ok_res.passed, f"Expected 2.0x to pass, got {ok_res}"

    bad_mult = verify_claim_grounding_detailed(
        "Non-exempt hourly employees earn 2.5x holiday premium pay.",
        "What is the holiday premium pay rate?",
        evidence,
    )
    assert not bad_mult.passed


def test_nearest_day_modifier_ignores_per_calendar_year() -> None:
    evidence = [
        "Eligible employees may request up to 15 working days per calendar year for a remote sprint."
    ]
    ok_res = verify_claim_grounding_detailed(
        "Employees may request up to 15 working days per calendar year for a remote sprint.",
        "How many working days are allowed for a remote sprint?",
        evidence,
    )
    assert ok_res.passed, f"Expected '15 working days' to pass, got {ok_res}"

    bad_mod = verify_claim_grounding_detailed(
        "Employees may request up to 15 calendar days for a remote sprint.",
        "How many days are allowed for a remote sprint?",
        evidence,
    )
    assert not bad_mod.passed
    assert bad_mod.failed_code == "condition_mismatch"


def test_generalization_overview_endpoint_returns_saved_artifacts() -> None:
    with TestClient(create_app()) as client:
        resp = client.get("/api/evaluation/generalization")
    assert resp.status_code == 200
    body = resp.json()
    assert body["company_fixture"] == "NexaCore Technologies"
    assert body["baseline_run"] is not None
    assert body["baseline_run"]["summary"]["total_questions"] == 60
    assert body["conflict_report"] is not None
    assert len(body["conflict_report"]["results"]) == 10
    assert body["lifecycle_report"] is not None
    assert body["lifecycle_report"]["technova_6_restored_cleanly"] is True
    assert body["failure_diagnosis"] is not None
    assert body["failure_diagnosis"]["manual_semantic_audit"]["fully_correct_count"] == 48
