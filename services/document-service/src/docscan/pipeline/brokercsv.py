"""Sales of securities from a CSV file in our own neutral layout (K19): strict validation, decimals,
size and row limits, UTF-8 (with or without BOM) only, and no cell that a spreadsheet would run as a
formula. No OCR, no tax: it only reads what the person (or a broker export they reshaped) lists.

Why a neutral layout: no broker's export layout is confirmed here from a primary source, and
brokers change theirs, so a parser written from memory would silently misread amounts. The columns
follow the ``broker_statement`` document type of the tax-engine rule pack, one row per trade:

  required  trade_date (YYYY-MM-DD), instrument, asset_kind, currency (3 capital letters),
            proceeds, cost
  optional  isin, venue, regulated_market (yes / no / empty), income_code (508, 5082, 509)

Amounts are plain decimals (``1234.56``: no sign, no thousands separator, no exponent, at most 8
decimals) in the trade's currency. Nothing is converted to euro here: that is the rule pack's
and the person's job. Errors name the row, the column and a code, never the cell's text (no tax
data in logs). The error list is capped, and a file with any error is refused as a whole."""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any

MAX_BYTES = 2 * 1024 * 1024
MAX_ROWS = 5000
MAX_COLUMNS = 20
MAX_CELL = 200
MAX_ISSUES = 50
LAYOUT = "neutral_csv_v1"
REQUIRED = ("trade_date", "instrument", "asset_kind", "currency", "proceeds", "cost")
OPTIONAL = ("isin", "venue", "regulated_market", "income_code")
ASSET_KINDS = frozenset(
    {"shares", "government_bonds", "bonds", "derivatives", "other", "crypto", "forex"}
)
INCOME_CODES = frozenset({"508", "5082", "509"})
DOC_TYPE = "broker_statement"
CONTENT_TYPE = "text/csv"
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r", "|", "%")
_AMOUNT = re.compile(r"[0-9]{1,15}(\.[0-9]{1,8})?")  # not \d: that takes any script's digits
_DATE = re.compile(r"([0-9]{4})-([0-9]{2})-([0-9]{2})")
_CURRENCY = re.compile(r"[A-Z]{3}")
_ISIN = re.compile(r"[A-Z]{2}[A-Z0-9]{9}[0-9]")


@dataclass(frozen=True)
class Issue:
    """One problem: ``row`` is the 1-based file line of the record (1 = header, 0 = whole file)."""

    row: int
    column: str
    code: str


class BrokerCsvError(ValueError):
    """The file is refused. ``issues`` never contain cell text."""

    def __init__(self, issues: list[Issue]):
        super().__init__(f"{len(issues)} problem(s), first: {issues[0].code}")
        self.issues = issues


@dataclass(frozen=True)
class Sale:
    """One trade as listed; amounts are in ``currency``."""

    row: int
    trade_date: date
    instrument: str
    asset_kind: str
    currency: str
    proceeds: Decimal
    cost: Decimal
    isin: str | None = None
    venue: str | None = None
    regulated_market: bool | None = None
    income_code: str | None = None

    def fields(self) -> list[dict[str, Any]]:
        """The ``broker_statement`` fields of this trade, in the extraction field shape."""
        values: list[tuple[str, str]] = [
            ("instrument", self.instrument),
            ("asset_kind", self.asset_kind),
            ("trade_date", self.trade_date.isoformat()),
            ("proceeds", format(self.proceeds, "f")),
            ("cost", format(self.cost, "f")),
            ("currency", self.currency),
            ("tax_year", str(self.trade_date.year)),
        ]
        optional = [
            ("isin", self.isin),
            ("venue", self.venue),
            ("income_code", self.income_code),
            ("regulated_market", _yes_no(self.regulated_market)),
        ]
        values += [(k, v) for k, v in optional if v is not None]
        return [
            {"key": k, "value": v, "confidence": 1.0, "page": None, "bbox": None, "checks": []}
            for k, v in values
        ]


def _yes_no(value: bool | None) -> str | None:
    return None if value is None else ("true" if value else "false")


@dataclass(frozen=True)
class BrokerImport:
    sales: tuple[Sale, ...]

    def to_extraction(self) -> dict[str, Any]:
        """The whole file as a document of type ``broker_statement``, one item per trade."""
        return {
            "doc_type": DOC_TYPE,
            "layout": LAYOUT,
            "status": "ok",
            "source": "csv",
            "items": [{"row": s.row, "fields": s.fields()} for s in self.sales],
        }


def sale_extraction(sale: Sale) -> dict[str, Any]:
    """One trade as the extraction of its own ``broker_statement`` document (the import makes
    one document per row, K19), in the shape a scan stores: ``fields``, ``missing_required``,
    ``checks``."""
    return {
        "doc_type": DOC_TYPE,
        "layout": LAYOUT,
        "source": "csv",
        "row": sale.row,
        "fields": sale.fields(),
        "missing_required": [],
        "checks": [],
    }


def template() -> str:
    """The header-only template file the client offers for download: every column, required ones
    first, no data row."""
    return ",".join((*REQUIRED, *OPTIONAL)) + "\r\n"


def parse_broker_csv(data: bytes) -> BrokerImport:
    """Parse and validate the whole file or raise BrokerCsvError."""
    text = _decode(data)
    rows = _read_rows(text)
    columns = _header(rows[0])
    issues: list[Issue] = []
    sales: list[Sale] = []
    for line, cells in rows[1:]:
        if len(cells) != len(columns):
            issues.append(Issue(line, "", "wrong_cell_count"))
            continue
        sale = _sale(line, dict(zip(columns, cells, strict=True)), issues)
        if sale is not None:
            sales.append(sale)
    if issues:
        raise BrokerCsvError(issues[:MAX_ISSUES])
    return BrokerImport(tuple(sales))


def _fail(code: str, row: int = 0, column: str = "") -> BrokerCsvError:
    return BrokerCsvError([Issue(row, column, code)])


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


def _read_rows(text: str) -> list[Any]:
    """Header cells first, then ``(line, cells)`` for every non-blank record."""
    reader = csv.reader(io.StringIO(text, newline=""), strict=True)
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
    if header is None:
        raise _fail("empty_file")
    if not rows:
        raise _fail("no_rows")
    return [header, *rows]


def _header(cells: list[str]) -> list[str]:
    if len(cells) > MAX_COLUMNS:
        raise _fail("too_many_columns", 1)
    names = [c.strip().lower() for c in cells]
    known = set(REQUIRED) | set(OPTIONAL)
    unknown = [n for n in names if n not in known]
    if unknown:
        raise _fail("unknown_column", 1)
    if len(set(names)) != len(names):
        raise _fail("duplicate_column", 1)
    missing = [n for n in REQUIRED if n not in names]
    if missing:
        raise _fail("missing_column", 1, missing[0])
    return names


def _sale(line: int, cells: dict[str, str], issues: list[Issue]) -> Sale | None:
    """The trade of one record, or None after recording each problem of it."""
    before = len(issues)
    values: dict[str, Any] = {}
    for name, raw in cells.items():
        value = raw.strip()
        code, parsed = _CELL_RULES[name](value, name in REQUIRED)
        if code:
            issues.append(Issue(line, name, code))
        else:
            values[name] = parsed
    if len(issues) > before:
        return None
    return Sale(row=line, **values)


def _text(value: str, required: bool) -> tuple[str | None, str | None]:
    if not value:
        return ("required", None) if required else (None, None)
    if len(value) > MAX_CELL:
        return "too_long", None
    if value.startswith(FORMULA_STARTS) or any(ord(c) < 32 for c in value):
        return "formula_or_control_character", None
    return None, value


def _isin(value: str, required: bool) -> tuple[str | None, str | None]:
    code, text = _text(value, required)
    if code or text is None:
        return code, text
    if not _ISIN.fullmatch(text) or not isin_checksum_ok(text):
        return "invalid_isin", None
    return None, text


def isin_checksum_ok(isin: str) -> bool:
    """ISO 6166: letters become two digits (A=10), then the Luhn check over all digits."""
    digits = "".join(str(int(c, 36)) for c in isin)
    total = 0
    for i, ch in enumerate(reversed(digits)):
        n = int(ch)
        if i % 2 == 1:
            n *= 2
            n -= 9 if n > 9 else 0
        total += n
    return total % 10 == 0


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
    return None, Decimal(value)


def _choice(value: str, allowed: frozenset[str], required: bool) -> tuple[str | None, str | None]:
    if not value and not required:
        return None, None
    return (None, value) if value in allowed else ("invalid_choice", None)


def _asset_kind(value: str, required: bool) -> tuple[str | None, str | None]:
    return _choice(value, ASSET_KINDS, required)


def _income_code(value: str, required: bool) -> tuple[str | None, str | None]:
    return _choice(value, INCOME_CODES, required)


def _currency(value: str, required: bool) -> tuple[str | None, str | None]:
    return (None, value) if _CURRENCY.fullmatch(value) else ("invalid_currency", None)


def _yes_no_cell(value: str, required: bool) -> tuple[str | None, bool | None]:
    table = {"": None, "yes": True, "no": False}
    return (None, table[value.lower()]) if value.lower() in table else ("invalid_choice", None)


_CELL_RULES = {
    "trade_date": _date,
    "instrument": _text,
    "asset_kind": _asset_kind,
    "currency": _currency,
    "proceeds": _amount,
    "cost": _amount,
    "isin": _isin,
    "venue": _text,
    "regulated_market": _yes_no_cell,
    "income_code": _income_code,
}
