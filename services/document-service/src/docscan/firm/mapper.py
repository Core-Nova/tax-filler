"""Rows of firm_file to the contract's ``File`` record (``RecordEnvelope`` with ``FileData``)."""

from __future__ import annotations

from typing import Any

from docscan.schemas.records import Envelope, iso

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
    ("doc_status", "docStatus"),
    ("revision", "revision"),
    ("note", "note"),
    ("request_id", "requestId"),
    ("request_item_id", "requestItemId"),
    ("uploaded_by", "uploadedBy"),
    ("failure_reason", "failureReason"),
    ("confidential", "confidential"),
    ("confidential_reason", "confidentialReason"),
    ("doc_type", "docType"),
)
# V23, no tipping-off (ЗМИП чл. 80 [verify]): the firm's own fields, never in a contact's view
FIRM_ONLY = frozenset({"note", "confidential", "confidentialReason", "docType"})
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
    "docStatus": "doc_status",
    "docType": "doc_type",
}


def sorting_of(row: dict[str, Any]) -> dict[str, Any] | None:
    """What the sorting rules found (AF12): the guess, its confidence, why a person is needed and
    the few fields filing needs; None for a file nothing was run on."""
    if row.get("sort_by") is None and row.get("sort_reason") is None:
        return None
    sorting: dict[str, Any] = {
        "decidedBy": row.get("sort_by"),
        "docType": row.get("sort_doc_type"),
        "confidence": row.get("sort_confidence"),
        "reason": row.get("sort_reason"),
        "rulesVersion": row.get("sort_rules_version"),
        "fields": row.get("sort_fields") or {},
    }
    return {k: v for k, v in sorting.items() if v is not None}


def file_data(
    row: dict[str, Any],
    for_firm: bool = True,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """``for_firm`` False is a portal contact's view: no sorting, note or confidentiality fields."""
    data: dict[str, Any] = {}
    for column, name in DATA_COLUMNS:
        value = row.get(column)
        if value is not None and (for_firm or name not in FIRM_ONLY):
            data[name] = str(value) if column.endswith("_id") and column != "uploaded_by" else value
    data["folder"] = f"{row['year']}/{row['kind'] or 'to_sort'}"
    shared = row.get("shared") and not row.get("confidential")
    data["visibility"] = "shared" if shared else "internal"
    data.update(extra or {})
    sorting = sorting_of(row) if for_firm else None
    if sorting is not None:
        data["sorting"] = sorting
    if row.get("deleted_at") is not None:
        data["deletedAt"] = iso(row["deleted_at"])
    return data


def hold_view(legal_hold: bool) -> dict[str, Any]:
    """``FileRetention`` of a file on hold itself (L1-12): held with no end date, never what for."""
    view = {"keepUntil": None, "held": True, "rule": "hold", "verify": False}
    return {**view, "legalHold": True} if legal_hold else view


def lock_of(row: dict[str, Any]) -> dict[str, Any] | None:
    if row["status"] != BOOKED:
        return None
    lock: dict[str, Any] = {"reason": LOCK_BOOKED}
    if row.get("locked_at") is not None:
        lock["since"] = iso(row["locked_at"])
    return lock


def actions_of(row: dict[str, Any], may_write: bool) -> list[dict[str, Any]]:
    """What this caller may do now: the moves out of the status, edit and delete unless locked."""
    if may_write and row.get("deleted_at") is not None:
        return [{"key": "restore", "kind": "command"}]
    if not may_write or row["status"] == "uploading":
        return []
    actions = FILES.actions(row["status"])
    if lock_of(row) is None and row["status"] != "rejected":
        actions += [{"key": "edit", "kind": "edit"}, {"key": "delete", "kind": "delete"}]
    return actions


def to_envelope(
    row: dict[str, Any],
    may_write: bool,
    for_firm: bool = True,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """``extra``: derived data (``retention``, ``isNew``) the service adds to ``FileData``;
    ``for_firm`` False leaves out what only the firm sees (:data:`FIRM_ONLY`, sorting)."""
    path = f"{PATH}/{row['id']}"
    return Envelope(
        id=str(row["id"]),
        type=RECORD_TYPE,
        version=row["version"],
        firm_id=str(row["firm_id"]),
        data=file_data(row, for_firm, extra),
        status=FILES.status(row["status"]),
        actions=actions_of(row, may_write),
        lock=lock_of(row),
        links={
            "self": path,
            "history": f"{path}/history",
            "content": f"{path}/content",
            "versions": f"{path}/versions",
        },
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    ).to_json()
