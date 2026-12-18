"""The neutral CSV layouts of the bookkeeping bridges (AF41 phase 2), pure functions.

No Bulgarian bookkeeping program's import format is documented with a source we could read
(skills/tax-law/bg/bookkeeping-bridges, section 1: every program is ``[verify]``), so these are our
own layouts, named and versioned, for a person to map in their program's generic CSV import:

- ``taxfiller.bank-statement.v1``: one ``opening`` row, one ``transaction`` row per entry and one
  ``closing`` row per statement in the file;
- ``taxfiller.file-index.v1``: one row per firm file of a client.

RFC 4180 (CRLF line ends, double quotes), UTF-8 without a byte order mark, a header row, the
delimiter a comma or a semicolon. Amounts are decimal strings with a point and are never signed:
``direction`` says ``C`` (credit) or ``D`` (debit), so no number cell starts with ``-``. Any text
cell a spreadsheet would read as a formula (``= + - @``, tab, CR) starts with ``'``.
"""

from __future__ import annotations

import csv
import io
from collections.abc import Iterable
from datetime import datetime
from decimal import Decimal
from typing import Any

from .export_build import csv_cell

STATEMENT_LAYOUT = "taxfiller.bank-statement.v1"
INDEX_LAYOUT = "taxfiller.file-index.v1"
DELIMITERS = {"comma": ",", "semicolon": ";"}
STATEMENT_COLUMNS = (
    "rowType", "statement", "statementId", "iban", "currency", "date", "valueDate", "amount",
    "direction", "counterpartyName", "counterpartyIban", "reference",
)  # fmt: skip
INDEX_COLUMNS = (
    "fileId", "entityId", "year", "period", "kind", "status", "docStatus", "source", "name",
    "contentType", "size", "pageCount", "uploadedAt", "contentPath",
)  # fmt: skip


def _writer(out: io.StringIO, delimiter: str) -> Any:
    return csv.writer(out, delimiter=DELIMITERS[delimiter], lineterminator="\r\n")


def _money(amount: str) -> tuple[str, str]:
    """(unsigned amount, C or D) of a decimal string; zero is a credit."""
    value = Decimal(amount)
    return str(abs(value)), "D" if value < 0 else "C"


def _balance_row(kind: str, n: int, st: dict[str, Any], day: str, amount: str) -> list[str]:
    value, direction = _money(amount)
    head = [kind, str(n), st.get("statementId"), st["iban"], st["currency"], day, None]
    return [csv_cell(v) for v in head] + [value, direction, "", "", ""]


def _transaction_row(n: int, st: dict[str, Any], tx: dict[str, Any]) -> list[str]:
    value, direction = _money(tx["amount"])
    head = [
        "transaction", str(n), st.get("statementId"), st["iban"], tx["currency"],
        tx["bookingDate"], tx.get("valueDate"),
    ]  # fmt: skip
    tail = [tx.get("counterpartyName"), tx.get("counterpartyIban"), tx.get("reference")]
    return [csv_cell(v) for v in head] + [value, direction] + [csv_cell(v) for v in tail]


def statement_csv(statement: dict[str, Any], delimiter: str = "comma") -> str:
    """``taxfiller.bank-statement.v1`` of a stored statement (``FileStatement`` of the contract)."""
    out = io.StringIO()
    writer = _writer(out, delimiter)
    writer.writerow(STATEMENT_COLUMNS)
    for n, st in enumerate(statement["statements"], start=1):
        writer.writerow(_balance_row("opening", n, st, st["periodFrom"], st["openingBalance"]))
        writer.writerows(_transaction_row(n, st, tx) for tx in st["transactions"])
        writer.writerow(_balance_row("closing", n, st, st["periodTo"], st["closingBalance"]))
    return out.getvalue()


def _stamp(value: datetime | None) -> str | None:
    return value.isoformat().replace("+00:00", "Z") if value is not None else None


def _index_row(row: dict[str, Any]) -> list[str]:
    file_id = str(row["id"])
    values = [
        file_id, str(row["entity_id"]) if row.get("entity_id") else None, str(row["year"]),
        row.get("period"), row.get("kind"), row["status"], row.get("doc_status"), row["source"],
        row["name"], row["content_type"], str(row["size"]),
        str(row["page_count"]) if row.get("page_count") is not None else None,
        _stamp(row.get("created_at")), f"/v1/files/{file_id}/content",
    ]  # fmt: skip
    return [csv_cell(v) for v in values]


def index_csv(rows: Iterable[dict[str, Any]], delimiter: str = "comma") -> str:
    """``taxfiller.file-index.v1``: one row per firm file (metadata only, never content or a
    note)."""
    out = io.StringIO()
    writer = _writer(out, delimiter)
    writer.writerow(INDEX_COLUMNS)
    writer.writerows(_index_row(r) for r in rows)
    return out.getvalue()
