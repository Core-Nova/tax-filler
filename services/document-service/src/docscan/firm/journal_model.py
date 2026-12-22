"""Domain types and wire mappers of the journal import (AF41, flag ``firm.journal_import``): the
key of an account mapping, the head of a new import, the views the routes answer with. Pure: no
I/O."""

from __future__ import annotations

import base64
import binascii
import re
import uuid
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Any

from docscan.schemas.problems import ProblemError
from docscan.schemas.records import iso

from .journal_csv import ACCOUNT

NIL = str(uuid.UUID(int=0))  # the entity key of a mapping or import for the client group as a whole
MAX_MAPPING_ROWS = 2000
MAX_LABEL = 100
PREVIEW, CONFIRMED = "preview", "confirmed"
_LINE_CURSOR = re.compile(r"line:([1-9][0-9]{0,6})")


@dataclass(frozen=True)
class MappingKey:
    """A client group of a firm and, optionally, one of its entities."""

    firm: str
    client: str
    entity: str | None

    @property
    def entity_key(self) -> str:
        return self.entity or NIL


@dataclass(frozen=True)
class ImportHead:
    """What a new preview is stored with besides the parsed file."""

    id: uuid.UUID
    key: MappingKey
    actor: str
    at: datetime
    expires_at: datetime
    unmapped: list[str]
    mapping_version: int | None
    layout: str


def mapping_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The rows of a PUT, checked: account codes by the strict rule, labels short and plain, each
    source account once. 400 with the first problem's code (never the value)."""
    if len(rows) > MAX_MAPPING_ROWS:
        raise ProblemError(400, "mapping_too_large", f"At most {MAX_MAPPING_ROWS} rows")
    seen: set[str] = set()
    checked = []
    for row in rows:
        source, target, label = row["sourceAccount"], row["targetAccount"], row.get("label")
        if not ACCOUNT.fullmatch(source) or not ACCOUNT.fullmatch(target):
            raise ProblemError(400, "invalid_account", "An account code is not valid")
        if source in seen:
            raise ProblemError(400, "duplicate_source_account", "A source account is listed twice")
        if label is not None and not _plain(label):
            raise ProblemError(400, "invalid_label", "A label is not valid")
        seen.add(source)
        checked.append({"source": source, "target": target, "label": label or None})
    return checked


def _plain(label: str) -> bool:
    return len(label) <= MAX_LABEL and not any(ord(c) < 32 or ord(c) == 127 for c in label)


def mapping_view(key: MappingKey, found: dict[str, Any] | None) -> dict[str, Any]:
    """``AccountMapping``: version 0 and no rows when the client has none yet."""
    rows = found["rows"] if found else []
    return {
        "clientId": key.client,
        "entityId": key.entity,
        "version": int(found["version"]) if found else 0,
        "rows": [
            {"sourceAccount": r["source_account"], "targetAccount": r["target_account"],
             "label": r["label"]}
            for r in rows
        ],
        "updatedAt": iso(found["updated_at"]) if found else None,
    }  # fmt: skip


def targets_of(found: dict[str, Any] | None) -> dict[str, str]:
    return {r["source_account"]: r["target_account"] for r in (found["rows"] if found else [])}


def _money(value: Decimal) -> str:
    return format(value.quantize(Decimal("0.01")), "f")


def import_view(row: dict[str, Any]) -> dict[str, Any]:
    """``JournalImport``: counts, the total as a decimal string, the date range, the unmapped
    accounts and the mapping version the preview was made with. Never a line's content."""
    return {
        "id": str(row["id"]),
        "clientId": str(row["client_id"]),
        "entityId": str(row["entity_id"]) if row["entity_id"] else None,
        "status": row["status"],
        "layout": row["layout"],
        "sha256": row["sha256"],
        "size": row["size"],
        "lineCount": row["line_count"],
        "accountCount": row["account_count"],
        "totals": [{"currency": row["currency"], "amount": _money(row["total"])}],
        "dateFrom": row["date_from"].isoformat(),
        "dateTo": row["date_to"].isoformat(),
        "unmappedAccounts": list(row["unmapped"]),
        "mappingVersion": row["mapping_version"],
        "createdAt": iso(row["created_at"]),
        "expiresAt": iso(row["expires_at"]),
        "confirmedAt": iso(row["confirmed_at"]),
    }


def line_view(row: dict[str, Any]) -> dict[str, Any]:
    """``JournalLine``: the source accounts as listed and, once confirmed, the mapped ones."""
    return {
        "line": row["line_no"],
        "row": row["file_row"],
        "entryDate": row["entry_date"].isoformat(),
        "documentNumber": row["document_number"],
        "debitAccount": row["debit_account"],
        "creditAccount": row["credit_account"],
        "debitTarget": row["debit_target"],
        "creditTarget": row["credit_target"],
        "amount": _money(row["amount"]),
        "currency": row["currency"],
        "counterpartyEik": row["counterparty_eik"],
        "description": row["description"],
    }


def encode_line_cursor(line_no: int) -> str:
    return base64.urlsafe_b64encode(f"line:{line_no}".encode()).decode()


def decode_line_cursor(cursor: str | None) -> int:
    """The last line number of the previous page (0 for the first); 400 ``invalid_cursor``."""
    if not cursor:
        return 0
    try:
        match = _LINE_CURSOR.fullmatch(base64.urlsafe_b64decode(cursor.encode()).decode())
    except (ValueError, binascii.Error, UnicodeDecodeError):
        match = None
    if match is None:
        raise ProblemError(400, "invalid_cursor", "The cursor is not valid")
    return int(match.group(1))
