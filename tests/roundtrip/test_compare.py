"""The comparison itself, on data without a PDF: it passes a match and names each difference."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from compare import expected_fields, golden_fields, mismatches, printed_rows
from rows import whole_down


@dataclass
class Field:
    value: str


def row(code: str, value: str) -> dict:
    return {"code": code, "label": {"bg": code, "en": code}, "value": value}


META = {
    "id": "x",
    "taxYear": 2026,
    "currency": "EUR",
    "appendices": ["1"],
    "expected": {
        "/currency": "EUR",
        "/totalBase": "25800.00",
        "/tax/result": "-433.55",
        "/tax/due": "1966.45",
    },
    "formRows": [
        row("main.IV.total_base", "25800.00"),
        row("main.IV.tax_due", "1966.45"),
        row("main.IV.to_pay", "0.00"),
        row("main.IV.to_refund", "433.00"),
    ],
}
READ = {
    "tax_year": Field("2026"),
    "currency": Field("EUR"),
    "rule_pack": Field("2026.0.1"),
    "iv_total_base": Field("25800.00"),
    "iv_tax_due": Field("1966.45"),
    "iv_to_pay": Field("0.00"),
    "iv_to_refund": Field("433.00"),
}


def test_a_matching_read_has_no_mismatch():
    assert mismatches(READ, META) == []


def test_the_refund_on_the_form_is_the_golden_result_cut_to_whole_units():
    assert golden_fields(META)["iv_to_refund"] == Decimal("433")
    assert golden_fields(META)["iv_to_pay"] == Decimal("0")
    assert whole_down(Decimal("306.77")) == Decimal("306")
    assert expected_fields(META)["iv_to_refund"] == Decimal("433.00")


def test_a_changed_amount_is_named_against_the_printed_row_and_the_golden_value():
    read = READ | {"iv_tax_due": Field("1966.54")}
    assert mismatches(read, META) == [
        "iv_tax_due: printed 1966.45, read 1966.54",
        "iv_tax_due: golden 1966.45, read 1966.54",
    ]


def test_a_missing_amount_a_wrong_year_and_a_wrong_currency_are_named():
    read = {k: v for k, v in READ.items() if k != "iv_total_base"} | {
        "tax_year": Field("2025"),
        "currency": Field("BGN"),
    }
    problems = mismatches(read, META)
    assert "iv_total_base: printed 25800.00, not read" in problems
    assert "iv_total_base: golden 25800.00, not read" in problems
    assert "tax_year: printed 2026, read 2025" in problems
    assert "currency: golden EUR, read BGN" in problems


def test_an_amount_the_printer_was_not_given_is_named():
    read = READ | {"iv_reliefs_total": Field("1.00")}
    assert mismatches(read, META) == [
        "iv_reliefs_total: read 1.00, but no such row was given to the printer"
    ]


def test_a_zero_row_may_be_missing_on_a_scan_but_an_amount_may_not():
    no_zero = {k: v for k, v in READ.items() if k != "iv_to_pay"}
    assert mismatches(no_zero, META) != []
    assert mismatches(no_zero, META, zero_rows_optional=True) == []
    no_amount = {k: v for k, v in READ.items() if k != "iv_tax_due"}
    assert mismatches(no_amount, META, zero_rows_optional=True) != []


def test_rows_of_an_appendix_part_iii_does_not_list_are_not_expected_on_the_page():
    meta = {**META, "formRows": [*META["formRows"], row("app5.total.amount", "0.00")]}
    assert "app5.total.amount" not in printed_rows(meta)
