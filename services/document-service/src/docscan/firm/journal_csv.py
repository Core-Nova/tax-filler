"""Journal entries from a CSV file in our own neutral layout ``taxfiller.journal.v1`` (AF41).

No Bulgarian bookkeeping program documents its import or export layout with a source we could read
(skills/tax-law/bg/bookkeeping-bridges, section 1), so this is our layout, named and versioned, made
from the common denominators of every program: one row per journal line.

  required  entry_date (YYYY-MM-DD), document_number, debit_account, credit_account,
            amount, currency (3 capital letters)
  optional  counterparty_eik, description

UTF-8 with or without BOM, a header row (case and space insensitive, any order, no other column),
comma or semicolon (read from the header line). Amounts are unsigned decimals with a point and at
most 2 decimals, read as ``Decimal`` only; one currency per file and nothing is converted. Account
codes are opaque (letters, digits, dot, dash, slash; at most 32): the account plan is the firm's
own. The hardening follows the broker CSV (``docscan.pipeline.brokercsv``): size, row, column and
cell limits, UTF-16, other encodings and NUL bytes refused, a cell a spreadsheet would run as a
formula refused. Pure: no I/O. Errors name the row, the column and a code, never the cell's text."""

from __future__ import annotations

import csv
import hashlib
import io
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any

from docscan.pipeline.brokercsv import FORMULA_STARTS, Issue

LAYOUT = "taxfiller.journal.v1"
MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 20_000
MAX_COLUMNS = 20
MAX_CELL = 200
MAX_DOCUMENT_NUMBER = 64
MAX_ISSUES = 50
REQUIRED = (
    "entry_date", "document_number", "debit_account", "credit_account", "amount", "currency",
)  # fmt: skip
OPTIONAL = ("counterparty_eik", "description")
ACCOUNT = re.compile(r"[A-Za-z0-9][A-Za-z0-9./-]{0,31}")  # ASCII only: \w takes any script
_AMOUNT = re.compile(r"[0-9]{1,15}(\.[0-9]{1,2})?")
_DATE = re.compile(r"([0-9]{4})-([0-9]{2})-([0-9]{2})")
_CURRENCY = re.compile(r"[A-Z]{3}")
_EIK = re.compile(r"[0-9]{9}|[0-9]{13}")

EikCheck = Callable[[str], bool]


def plain_eik(value: str) -> bool:
    """The fallback when the country adapter has no EIK rule: 9 or 13 digits, no checksum."""
    return _EIK.fullmatch(value) is not None


class JournalCsvError(ValueError):
    """The file is refused. ``issues`` never contain cell text."""

    def __init__(self, issues: list[Issue]):
        super().__init__(f"{len(issues)} problem(s), first: {issues[0].code}")
        self.issues = issues


@dataclass(frozen=True)
class JournalLine:
    """One journal line as listed; ``row`` is its 1-based line in the file (1 = header)."""

    row: int
    entry_date: date
    document_number: str
    debit_account: str
    credit_account: str
    amount: Decimal
    currency: str
    counterparty_eik: str | None = None
    description: str | None = None


@dataclass(frozen=True)
class JournalFile:
    """The parsed file: its lines, its one currency and what a preview shows of it."""

    lines: tuple[JournalLine, ...]
    currency: str
    sha256: str
    size: int

    @property
    def total(self) -> Decimal:
        return sum((line.amount for line in self.lines), Decimal(0))

    @property
    def date_from(self) -> date:
        return min(line.entry_date for line in self.lines)

    @property
    def date_to(self) -> date:
        return max(line.entry_date for line in self.lines)

    def source_accounts(self) -> list[str]:
        """Every account the lines name (debit and credit), sorted."""
        return sorted({a for line in self.lines for a in (line.debit_account, line.credit_account)})


def parse_journal_csv(data: bytes, eik_valid: EikCheck = plain_eik) -> JournalFile:
    """Parse and validate the whole file or raise ``JournalCsvError``."""
    text = _decode(data)
    delimiter = _delimiter(text)
    rows = _read_rows(text, delimiter)
    columns = _header(rows[0])
    issues: list[Issue] = []
    lines: list[JournalLine] = []
    for number, cells in rows[1:]:
        if len(cells) != len(columns):
            issues.append(Issue(number, "", "wrong_cell_count"))
            continue
        line = _line(number, dict(zip(columns, cells, strict=True)), eik_valid, issues)
        if line is not None:
            lines.append(line)
    _check_currency(lines, issues)
    if issues:
        raise JournalCsvError(issues[:MAX_ISSUES])
    digest = hashlib.sha256(data).hexdigest()
    return JournalFile(tuple(lines), lines[0].currency, digest, len(data))


def _fail(code: str, row: int = 0, column: str = "") -> JournalCsvError:
    return JournalCsvError([Issue(row, column, code)])


def _decode(data: bytes) -> str:
    if len(data) > MAX_BYTES:
        raise _fail("file_too_large")
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        raise _fail("encoding_not_utf8")
    if b"\x00" in data:
        raise _fail("binary_content")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise _fail("encoding_not_utf8") from None
    if not text.strip():
        raise _fail("empty_file")
    return text


def _delimiter(text: str) -> str:
    """Comma or semicolon, from the header line: exactly one of them must be in it."""
    header = text.partition("\n")[0]
    found = [d for d in (",", ";") if d in header]
    if len(found) != 1:
        raise _fail("ambiguous_delimiter" if found else "unknown_delimiter", 1)
    return found[0]


def _read_rows(text: str, delimiter: str) -> list[Any]:
    """Header cells first, then ``(line, cells)`` for every non-blank record."""
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter, strict=True)
    header: list[str] | None = None
    rows: list[Any] = []
    last = 0
    try:
        for cells in reader:
            start, last = last + 1, reader.line_num  # a quoted line break makes a record span lines
            if header is None:
                header = cells
                continue
            if not any(c.strip() for c in cells):
                continue  # a blank line
            if len(rows) >= MAX_ROWS:
                raise _fail("too_many_rows")
            rows.append((start, cells))
    except csv.Error:
        raise _fail("malformed_csv", reader.line_num) from None
    if not rows:
        raise _fail("no_rows")
    return [header, *rows]


def _header(cells: list[str]) -> list[str]:
    if len(cells) > MAX_COLUMNS:
        raise _fail("too_many_columns", 1)
    names = [c.strip().lower() for c in cells]
    known = set(REQUIRED) | set(OPTIONAL)
    if any(n not in known for n in names):
        raise _fail("unknown_column", 1)
    if len(set(names)) != len(names):
        raise _fail("duplicate_column", 1)
    missing = [n for n in REQUIRED if n not in names]
    if missing:
        raise _fail("missing_column", 1, missing[0])
    return names


def _line(
    number: int, cells: dict[str, str], eik_valid: EikCheck, issues: list[Issue]
) -> JournalLine | None:
    """The journal line of one record, or None after recording each problem of it."""
    before = len(issues)
    values: dict[str, Any] = {}
    for name, raw in cells.items():
        code, parsed = _cell(name, raw.strip(), eik_valid)
        if code:
            issues.append(Issue(number, name, code))
        else:
            values[name] = parsed
    if len(issues) > before:
        return None
    if values["debit_account"] == values["credit_account"]:
        issues.append(Issue(number, "credit_account", "same_account"))
        return None
    return JournalLine(row=number, **values)


def _cell(name: str, value: str, eik_valid: EikCheck) -> tuple[str | None, Any]:
    if name == "counterparty_eik":
        return _eik(value, eik_valid)
    return _CELL_RULES[name](value, name in REQUIRED)


def _check_currency(lines: list[JournalLine], issues: list[Issue]) -> None:
    """One currency per file: the first line whose currency differs is refused."""
    first = lines[0].currency if lines else None
    other = next((line for line in lines if line.currency != first), None)
    if other is not None:
        issues.append(Issue(other.row, "currency", "mixed_currencies"))


def _text(value: str, required: bool, limit: int = MAX_CELL) -> tuple[str | None, str | None]:
    if not value:
        return ("required", None) if required else (None, None)
    if len(value) > limit:
        return "too_long", None
    if value.startswith(FORMULA_STARTS) or any(ord(c) < 32 or ord(c) == 127 for c in value):
        return "formula_or_control_character", None
    return None, value


def _document_number(value: str, required: bool) -> tuple[str | None, str | None]:
    return _text(value, required, MAX_DOCUMENT_NUMBER)


def _account(value: str, required: bool) -> tuple[str | None, str | None]:
    if not value:
        return "required", None
    return (None, value) if ACCOUNT.fullmatch(value) else ("invalid_account", None)


def _date(value: str, required: bool) -> tuple[str | None, date | None]:
    match = _DATE.fullmatch(value)
    if not match:
        return "invalid_date", None
    year, month, day = (int(g) for g in match.groups())
    try:
        parsed = date(year, month, day)
    except ValueError:
        return "invalid_date", None
    return (None, parsed) if 2000 <= year <= 2100 else ("date_out_of_range", None)


def _amount(value: str, required: bool) -> tuple[str | None, Decimal | None]:
    if not _AMOUNT.fullmatch(value):
        return "invalid_amount", None
    amount = Decimal(value)
    return (None, amount) if amount > 0 else ("zero_amount", None)


def _currency(value: str, required: bool) -> tuple[str | None, str | None]:
    return (None, value) if _CURRENCY.fullmatch(value) else ("invalid_currency", None)


def _eik(value: str, eik_valid: EikCheck) -> tuple[str | None, str | None]:
    if not value:
        return None, None
    if _EIK.fullmatch(value) is None or not eik_valid(value):
        return "invalid_eik", None
    return None, value


_CELL_RULES: dict[str, Callable[[str, bool], tuple[str | None, Any]]] = {
    "entry_date": _date,
    "document_number": _document_number,
    "debit_account": _account,
    "credit_account": _account,
    "amount": _amount,
    "currency": _currency,
    "description": _text,
}
