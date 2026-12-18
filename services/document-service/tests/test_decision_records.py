"""Runs contracts/permissions/decision-records.yaml (shared with Kotlin and TypeScript)."""

from datetime import datetime
from pathlib import Path
from typing import Any

import pytest
import yaml

from docscan.authz import (
    Allow,
    Decision,
    DecisionMeta,
    DecisionSampling,
    Deny,
    Person,
    Resource,
    Service,
    Subject,
    fails_closed,
    keeps_record,
    to_decision_record,
)
from docscan.authz.catalogue import DENY_REASONS, PERMISSIONS

REPO = Path(__file__).resolve().parents[3]
RECORDS_YAML = REPO / "contracts" / "permissions" / "decision-records.yaml"
CASE_KEYS = {
    "name", "subject", "permission", "resource", "decision", "decisionId", "requestId",
    "traceId", "service", "time", "sampling", "draw", "expect",
}  # fmt: skip

ROOT = yaml.safe_load(RECORDS_YAML.read_text(encoding="utf-8"))


def _subject(raw: dict[str, Any]) -> Subject:
    if "service" in raw:
        return Service(raw["service"])
    return Person(
        sub=raw["sub"],
        actor=raw.get("actor"),
        roles=frozenset(raw.get("roles", [])),
        ws=raw.get("ws"),
        ws_roles=frozenset(raw.get("wsRoles", [])),
    )


def _resource(raw: dict[str, Any]) -> Resource:
    return Resource(
        raw["type"],
        str(raw["id"]),
        raw.get("owner"),
        raw.get("taxYear"),
        firm=raw.get("firm"),
        client=raw.get("client"),
    )


def _decision(raw: dict[str, Any]) -> Decision:
    if raw["decision"] == "deny":
        assert raw["reason"] in DENY_REASONS
        return Deny(raw["reason"])
    return Allow(raw["relationship"], raw["bundle"], raw.get("needsSecondApprover", False))


def test_version() -> None:
    assert ROOT["version"] == 1


@pytest.mark.parametrize("case", ROOT["cases"], ids=[c["name"] for c in ROOT["cases"]])
def test_decision_record(case: dict[str, Any]) -> None:
    assert set(case) <= CASE_KEYS
    assert case["permission"] in PERMISSIONS
    defaults = ROOT["defaults"]
    subject = _subject(ROOT["subjects"][case["subject"]])
    decision = _decision(case["decision"])
    meta = DecisionMeta(
        decision_id=case["decisionId"],
        time=datetime.fromisoformat(case.get("time", defaults["time"]).replace("Z", "+00:00")),
        service=case.get("service", defaults["service"]),
        request_id=case.get("requestId"),
        trace_id=case.get("traceId"),
    )
    resource = _resource(ROOT["resources"][case["resource"]])
    record = to_decision_record(subject, case["permission"], resource, decision, meta)
    assert record == case["expect"]["record"]
    rates = case.get("sampling", defaults["sampling"])
    sampling = DecisionSampling(rates["ownerReadRate"], rates["ownerWriteRate"])
    assert keeps_record(record, case["draw"], sampling) is case["expect"]["recorded"]
    assert fails_closed(subject, decision) is case["expect"]["failsClosed"]
