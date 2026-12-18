"""TP05: the events document-service publishes, built by its own publishing code, satisfy
their schema in ``contracts/asyncapi/events.yaml`` (the channel whose address is the subject),
after the publisher's ``schemaVersion`` stamp. Needs no running service: the bus is a recorder
and the database a stub."""

from __future__ import annotations

import asyncio
import re
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import jsonschema
import pytest
import yaml

from docscan.config import Settings
from docscan.events.worker import Worker
from docscan.schemas.events import stamp
from docscan.services.documents import DocumentService

CATALOGUE = Path(__file__).resolve().parents[4] / "contracts" / "asyncapi" / "events.yaml"
DOC_ID = "3f2b8c1e-5d4a-4b7e-9a10-0c1d2e3f4a5b"


# Known gap, to be closed in contracts/asyncapi/events.yaml (DocumentFailed does not declare the
# field the worker puts on every document event); listed here so the test does not hide new ones.
KNOWN_UNDECLARED = {("document.failed", "templateSetVersion")}


def _catalogue() -> dict[str, Any]:
    return yaml.safe_load(CATALOGUE.read_text(encoding="utf-8"))


def _schema_name(catalogue: dict[str, Any], subject: str) -> str | None:
    for channel in catalogue["channels"].values():
        if re.fullmatch(
            re.sub(r"\\{[a-z]+\\}", "[^.]+", re.escape(channel.get("address", ""))), subject
        ):
            ref = next(iter(channel["messages"].values()))["$ref"].rsplit("/", 1)[-1]
            return catalogue["components"]["messages"][ref]["payload"]["$ref"].rsplit("/", 1)[-1]
    return None


def _declared(catalogue: dict[str, Any], schema: dict[str, Any]) -> set[str]:
    if "$ref" in schema:
        return _declared(
            catalogue, catalogue["components"]["schemas"][schema["$ref"].rsplit("/", 1)[-1]]
        )
    names = set(schema.get("properties", {}))
    for part in schema.get("allOf", []):
        names |= _declared(catalogue, part)
    return names


def problems(subject: str, payload: dict[str, Any]) -> list[str]:
    """What is wrong with [payload] as sent on [subject]: violations and undeclared fields."""
    catalogue = _catalogue()
    name = _schema_name(catalogue, subject)
    if name is None:
        return [f"{subject} is not a channel of the catalogue"]
    stamped = stamp(subject, dict(payload))
    root = {"components": catalogue["components"], "$ref": f"#/components/schemas/{name}"}
    validator = jsonschema.Draft202012Validator(root, format_checker=jsonschema.FormatChecker())
    found = [e.message for e in validator.iter_errors(stamped)]
    schema = catalogue["components"]["schemas"][name]
    declared = _declared(catalogue, schema)
    return found + [
        f"undeclared field {k}"
        for k in stamped
        if k not in declared and (subject, k) not in KNOWN_UNDECLARED
    ]


class RecordingBus:
    def __init__(self) -> None:
        self.sent: list[tuple[str, dict[str, Any]]] = []

    async def publish(
        self, subject: str, payload: dict[str, Any], msg_id: str | None = None
    ) -> None:
        self.sent.append((subject, payload))


def _doc(**over: Any) -> dict[str, Any]:
    doc = {
        "id": DOC_ID,
        "owner_id": "user-1",
        "case_id": "case-1",
        "tax_year": 2026,
        "actor_id": "user-1",
        "template_set_version": "2026.1",
        "status": "done",
        "failure_reason": None,
    }
    return {**doc, **over}


def _worker(bus: RecordingBus) -> Worker:
    worker = Worker.__new__(Worker)
    worker.s = Settings()
    worker.bus = bus
    return worker


def _assert_all_valid(bus: RecordingBus, *expected: str) -> None:
    assert {s for s, _ in bus.sent} >= set(expected)
    for subject, payload in bus.sent:
        assert problems(subject, payload) == [], subject


EXTRACTED = {
    "doc_type": "sb_45_1",
    "layout": "label_value",
    "template_version": 3,
    "page_count": 1,
    "missing_required": ["employer_eik"],
    "fields": [
        {
            "key": "taxable_income",
            "type": "money",
            "value": "12345.60",
            "confidence": 0.97,
            "page": 1,
            "bbox": [0.1, 0.2, 0.3, 0.4],
            "checks": [{"name": "money", "ok": True}],
        },
        {
            "key": "tax_year",
            "type": "year",
            "value": None,
            "confidence": 0.5,
            "page": None,
            "bbox": None,
            "checks": [],
        },
    ],
}


async def _publish_outcomes(worker) -> None:
    await worker._publish_outcome(_doc(status="done"), EXTRACTED)
    await worker._publish_outcome(_doc(status="needs_review"), EXTRACTED)
    await worker._publish_outcome(_doc(status="failed", failure_reason="processing_error"), None)
    await worker._publish_outcome(
        _doc(status="unknown", failure_reason="unknown_document"), None
    )


def test_document_extracted_and_failed_match_the_catalogue():
    bus = RecordingBus()
    worker = _worker(bus)
    asyncio.run(_publish_outcomes(worker))
    _assert_all_valid(bus, "document.extracted", "document.failed")


def test_user_erasure_completed_matches_the_catalogue():
    bus = RecordingBus()
    asyncio.run(_worker(bus)._confirm_erasure(DOC_ID))
    _assert_all_valid(bus, Settings().erasure_completed_subject)


async def _publish_upload_events(service, principal) -> None:
    await service._publish_scan(_doc(status="uploaded"), principal)
    await service._publish_rejected(_doc(status="uploaded"), principal, "malware_detected")


def test_upload_events_match_the_catalogue():
    bus = RecordingBus()
    service = DocumentService.__new__(DocumentService)
    service.s = Settings()
    service.bus = bus
    principal = SimpleNamespace(audit_actor="user-1")

    asyncio.run(_publish_upload_events(service, principal))
    subjects = {s for s, _ in bus.sent}
    assert {"document.uploaded", "document.failed"} <= subjects
    for subject, payload in bus.sent:
        assert problems(subject, payload) == [], subject


def test_the_check_refuses_a_payload_that_breaks_the_contract():
    assert problems("document.failed", {"documentId": "not-a-uuid"})
    assert problems("document.nothing", {}) == [
        "document.nothing is not a channel of the catalogue"
    ]
    assert "undeclared field extra" in problems(
        "document.deleted", {**_doc(), "actorId": "u", "ownerId": "u", "extra": 1}
    )


@pytest.mark.parametrize("country", ["BG"])
def test_the_scan_job_matches_the_catalogue(country):
    subject = Settings().scan_subject_for(country)
    assert problems(subject, {"documentId": DOC_ID, "country": country}) == []
