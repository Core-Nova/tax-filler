"""Rows of firm_file to the contract's ``File`` record (``RecordEnvelope`` with ``FileData``)."""

from __future__ import annotations

from typing import Any

from docscan.records import Envelope, iso

from .model import BOOKED, FILES, LOCK_BOOKED

RECORD_TYPE = "file"
PATH = "/v1/files"

# column -> FileData property
DATA_COLUMNS = (
    ("client_id", "clientId"),
    ("entity_id", "entityId"),
    ("year", "year"),
    ("kind", "kind"),
    ("period", "period"),
    ("name", "name"),
    ("source", "source"),
    ("content_type", "contentType"),
    ("size", "size"),
    ("page_count", "pageCount"),
    ("shared", "shared"),
    ("note", "note"),
    ("request_id", "requestId"),
    ("request_item_id", "requestItemId"),
    ("uploaded_by", "uploadedBy"),
    ("failure_reason", "failureReason"),
)
# FileData property -> column, for the fields an edit may change
EDITABLE = {
    "clientId": "client_id",
    "entityId": "entity_id",
    "year": "year",
    "kind": "kind",
    "period": "period",
    "name": "name",
    "note": "note",
    "shared": "shared",
}


def file_data(row: dict[str, Any]) -> dict[str, Any]:
    data: dict[str, Any] = {}
    for column, name in DATA_COLUMNS:
        value = row.get(column)
        if value is not None:
            data[name] = str(value) if column.endswith("_id") and column != "uploaded_by" else value
    data["folder"] = f"{row['year']}/{row['kind'] or 'to_sort'}"
    if row.get("deleted_at") is not None:
        data["deletedAt"] = iso(row["deleted_at"])
    return data


def lock_of(row: dict[str, Any]) -> dict[str, Any] | None:
    if row["status"] != BOOKED:
        return None
    lock: dict[str, Any] = {"reason": LOCK_BOOKED}
    if row.get("locked_at") is not None:
        lock["since"] = iso(row["locked_at"])
    return lock


def actions_of(row: dict[str, Any], may_write: bool) -> list[dict[str, Any]]:
    """What this caller may do now: the moves out of the status, edit and delete unless locked."""
    if not may_write or row.get("deleted_at") is not None or row["status"] == "uploading":
        return []
    actions = FILES.actions(row["status"])
    if lock_of(row) is None and row["status"] != "rejected":
        actions += [{"key": "edit", "kind": "edit"}, {"key": "delete", "kind": "delete"}]
    return actions


def to_envelope(row: dict[str, Any], may_write: bool) -> dict[str, Any]:
    path = f"{PATH}/{row['id']}"
    return Envelope(
        id=str(row["id"]),
        type=RECORD_TYPE,
        version=row["version"],
        firm_id=str(row["firm_id"]),
        data=file_data(row),
        status=FILES.status(row["status"]),
        actions=actions_of(row, may_write),
        lock=lock_of(row),
        links={"self": path, "history": f"{path}/history", "content": f"{path}/content"},
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    ).to_json()
