"""PV15: payload schema versions and upcasters."""

from pathlib import Path

import yaml

from docscan.schemas.events import EVENT_VERSIONS, FIELD, current, decode, stamp, upcast

VERSIONS = Path(__file__).resolve().parents[3] / "contracts" / "events" / "versions.yaml"


def test_the_table_is_the_contracts_table():
    assert yaml.safe_load(VERSIONS.read_text(encoding="utf-8"))["events"] == EVENT_VERSIONS
    assert current("no.such.subject") == 1


def test_stamp_adds_the_current_version_only_when_missing():
    assert stamp("document.extracted", {"documentId": "d-1"}) == {FIELD: 1, "documentId": "d-1"}
    assert stamp("document.extracted", {FIELD: 4, "a": 1}) == {FIELD: 4, "a": 1}


def test_upcasters_chain_from_the_payload_version():
    steps = {
        ("x.renamed", 1): lambda p: {
            **{k: v for k, v in p.items() if k != "user_id"},
            "userId": p["user_id"],
        },
        ("x.renamed", 2): lambda p: {**p, "kind": "default"},
    }
    out = upcast("x.renamed", {"user_id": "u-1"}, steps)
    assert out == {"userId": "u-1", "kind": "default", FIELD: 3}
    assert upcast("x.renamed", {FIELD: 3, "userId": "u-1"}, steps) == {FIELD: 3, "userId": "u-1"}
    assert upcast("x.other", {"user_id": "u-1"}, steps) == {"user_id": "u-1"}


def test_decode_reads_tolerantly():
    payload = decode(
        "user.deleted", b'{"schemaVersion": 7, "userId": "u-1", "futureField": {"x": 1}}'
    )
    assert payload["userId"] == "u-1"
    assert decode("user.deleted", b"[1]") == [1]
