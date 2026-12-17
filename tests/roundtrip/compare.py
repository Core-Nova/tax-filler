"""What document-service read from a printed form 2001, against the print and the golden case.

Pure functions on plain data, so they can be tested without a PDF (``test_compare.py``). ``meta``
is the JSON the Kotlin render step writes beside each PDF: ``currency``, ``expected`` (the golden
values by JSON pointer), ``appendices`` and ``formRows`` (the rows the printer was given, with
their stable codes).
"""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation
from typing import Any

from rows import (
    FIELD_ROWS,
    GOLDEN_COMMON,
    GOLDEN_FREELANCER,
    GOLDEN_RENT,
    HEADER_FIELDS,
    whole_down,
)


def _dec(value: object) -> Decimal | None:
    try:
        return Decimal(str(value))
    except InvalidOperation:
        return None


def _printed(code: str, listed: set[str]) -> bool:
    """Whether the printer prints the row (unlisted appendices are left out)."""
    match = re.match(r"app([A-Za-z0-9]+)\.", code)
    return match is None or match.group(1) in listed


def printed_rows(meta: dict[str, Any]) -> dict[str, Decimal]:
    """The amount of every printed row by its code (rows of unlisted appendices are not printed)."""
    listed = {str(a) for a in meta["appendices"]}
    return {r["code"]: Decimal(r["value"]) for r in meta["formRows"] if _printed(r["code"], listed)}


def expected_fields(meta: dict[str, Any]) -> dict[str, Decimal]:
    """The amount the printout shows for each template field (the engine row it was given)."""
    rows = printed_rows(meta)
    return {key: rows[code] for key, code in FIELD_ROWS.items() if code in rows}


def golden_fields(meta: dict[str, Any]) -> dict[str, Decimal]:
    """The golden case's amounts as the form shows them (row 12 cut to whole units)."""
    expected = meta["expected"]
    rows = printed_rows(meta)
    pointers = dict(GOLDEN_COMMON)
    if rows.get("app3.income[1].gross"):  # a freelance income: appendix 3 has an income row
        pointers |= GOLDEN_FREELANCER
    if rows.get("app4.income[1].gross"):  # a rent: appendix 4 has an income row
        pointers |= GOLDEN_RENT
    out = {field: Decimal(expected[p]) for p, field in pointers.items() if p in expected}
    if "/tax/result" in expected:
        result = Decimal(expected["/tax/result"])
        out["iv_to_pay"] = max(result, Decimal(0))
        out["iv_to_refund"] = whole_down(max(-result, Decimal(0)))
    return out


def read_values(fields: dict[str, Any]) -> dict[str, Decimal]:
    """The amounts document-service read, as Decimals (text fields are not amounts)."""
    out = {}
    for key in FIELD_ROWS:
        if key in fields and (value := _dec(fields[key].value)) is not None:
            out[key] = value
    return out


def mismatches(
    fields: dict[str, Any], meta: dict[str, Any], *, zero_rows_optional: bool = False
) -> list[str]:
    """Every difference between the read fields, the printed rows and the golden case.

    Empty when the form reads back. ``zero_rows_optional``: a row printed as 0,00 may be missing
    from what was read (Tesseract drops some long wrapped labels of rows that carry nothing); a
    row with an amount never may."""
    problems: list[str] = []
    read = read_values(fields)
    printed = expected_fields(meta)
    golden = golden_fields(meta)
    for key, want in printed.items():
        if key not in read:
            if not (zero_rows_optional and want == 0):
                problems.append(f"{key}: printed {want}, not read")
        elif read[key] != want:
            problems.append(f"{key}: printed {want}, read {read[key]}")
    for key in sorted(read.keys() - printed.keys()):
        problems.append(f"{key}: read {read[key]}, but no such row was given to the printer")
    for key, want in golden.items():
        if key not in read:
            if not (zero_rows_optional and want == 0):
                problems.append(f"{key}: golden {want}, not read")
        elif read[key] != want:
            problems.append(f"{key}: golden {want}, read {read[key]}")
    problems += _header_problems(fields, meta)
    return problems


def _header_problems(fields: dict[str, Any], meta: dict[str, Any]) -> list[str]:
    problems = []
    for key in HEADER_FIELDS:
        if key not in fields:
            problems.append(f"{key}: not read")
    year = str(meta["taxYear"])
    if "tax_year" in fields and fields["tax_year"].value != year:
        problems.append(f"tax_year: printed {year}, read {fields['tax_year'].value}")
    wanted = meta["expected"].get("/currency", meta["currency"])
    if "currency" in fields and fields["currency"].value != wanted:
        problems.append(f"currency: golden {wanted}, read {fields['currency'].value}")
    return problems
