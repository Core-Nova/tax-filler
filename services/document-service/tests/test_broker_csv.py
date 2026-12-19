"""K19: the neutral broker CSV. One test per rule; every value here is made up."""

from __future__ import annotations

import json
from datetime import date
from decimal import Decimal

import pytest

from docscan.pipeline import brokercsv as bc
from docscan.pipeline.brokercsv import BrokerCsvError, isin_checksum_ok, parse_broker_csv

HEADER = "trade_date,instrument,asset_kind,currency,proceeds,cost"
GOOD = "2025-03-14,Example Corp,shares,EUR,1200.50,1000"


def csv_of(*lines: str, header: str = HEADER) -> bytes:
    return ("\r\n".join([header, *lines]) + "\r\n").encode("utf-8")


def issues_of(data: bytes) -> list[tuple[int, str, str]]:
    with pytest.raises(BrokerCsvError) as info:
        parse_broker_csv(data)
    return [(i.row, i.column, i.code) for i in info.value.issues]


def test_a_valid_file_gives_one_sale_per_row_with_decimals():
    imported = parse_broker_csv(csv_of(GOOD, "2025-04-01,Fund A,bonds,USD,0.1,0.30000001"))
    first, second = imported.sales
    assert (first.row, first.trade_date, first.instrument) == (2, date(2025, 3, 14), "Example Corp")
    assert first.proceeds == Decimal("1200.50")
    assert first.cost == Decimal("1000")
    assert isinstance(first.proceeds, Decimal)
    assert isinstance(second.cost, Decimal)
    assert second.cost == Decimal("0.30000001")
    assert second.proceeds + second.cost == Decimal("0.40000001")


def test_optional_columns_are_read_and_validated():
    header = HEADER + ",isin,venue,regulated_market,income_code"
    row = GOOD + ",US0378331005,XNAS,Yes,508"
    sale = parse_broker_csv(csv_of(row, header=header)).sales[0]
    assert (sale.isin, sale.venue, sale.regulated_market, sale.income_code) == (
        "US0378331005",
        "XNAS",
        True,
        "508",
    )
    empty = parse_broker_csv(csv_of(GOOD + ",,,,", header=header)).sales[0]
    assert (empty.isin, empty.venue, empty.regulated_market, empty.income_code) == (None,) * 4
    assert (
        parse_broker_csv(csv_of(GOOD + ",,,no,", header=header)).sales[0].regulated_market is False
    )


def test_extraction_has_the_broker_statement_shape_and_no_floats():
    out = parse_broker_csv(csv_of(GOOD)).to_extraction()
    assert (out["doc_type"], out["layout"], out["source"]) == ("broker_statement", bc.LAYOUT, "csv")
    fields = {f["key"]: f["value"] for f in out["items"][0]["fields"]}
    assert fields == {
        "instrument": "Example Corp",
        "asset_kind": "shares",
        "trade_date": "2025-03-14",
        "proceeds": "1200.50",
        "cost": "1000",
        "currency": "EUR",
        "tax_year": "2025",
    }
    assert all(isinstance(v, str) for v in fields.values())
    json.dumps(out)  # serialisable as it is


def test_no_tax_is_computed():
    out = json.dumps(parse_broker_csv(csv_of(GOOD)).to_extraction())
    assert "tax" not in out.replace("tax_year", "")
    assert "gain" not in out


# ---------------------------------------------------------------- encodings
def test_utf8_with_and_without_bom_give_the_same_result_and_cyrillic_survives():
    body = "2025-03-14,Пример АД,shares,BGN,10,5"
    plain = csv_of(body)
    with_bom = b"\xef\xbb\xbf" + plain
    assert parse_broker_csv(plain) == parse_broker_csv(with_bom)
    assert parse_broker_csv(with_bom).sales[0].instrument == "Пример АД"


def test_other_encodings_are_refused():
    utf16 = csv_of(GOOD).decode("ascii").encode("utf-16")
    assert issues_of(utf16) == [(0, "", "encoding_not_utf8")]
    cp1251 = csv_of("2025-03-14,Пример,shares,BGN,1,1").decode("utf-8").encode("cp1251")
    assert issues_of(cp1251) == [(0, "", "encoding_not_utf8")]
    assert issues_of(b"a,b\x00c\n") == [(0, "", "binary_content")]


# ---------------------------------------------------------------- limits
def test_size_limit(monkeypatch):
    monkeypatch.setattr(bc, "MAX_BYTES", 100)
    assert issues_of(csv_of(*[GOOD] * 5)) == [(0, "", "file_too_large")]


def test_row_limit_counts_records_and_blank_lines_do_not_count(monkeypatch):
    monkeypatch.setattr(bc, "MAX_ROWS", 3)
    assert len(parse_broker_csv(csv_of(GOOD, "", GOOD, "  , , , , , ", GOOD)).sales) == 3
    assert issues_of(csv_of(*[GOOD] * 4)) == [(0, "", "too_many_rows")]


def test_the_real_limits_are_sane():
    assert bc.MAX_ROWS == 5000
    assert bc.MAX_BYTES == 2 * 1024 * 1024
    assert len(parse_broker_csv(csv_of(*[GOOD] * bc.MAX_ROWS)).sales) == bc.MAX_ROWS


def test_column_and_cell_limits():
    many = ",".join(f"c{i}" for i in range(bc.MAX_COLUMNS + 1))
    assert issues_of((many + "\n1\n").encode()) == [(1, "", "too_many_columns")]
    long_name = "x" * (bc.MAX_CELL + 1)
    assert issues_of(csv_of(f"2025-03-14,{long_name},shares,EUR,1,1")) == [
        (2, "instrument", "too_long")
    ]


def test_a_huge_quoted_field_is_malformed_not_a_memory_problem():
    data = csv_of('2025-03-14,"' + "a" * 300_000 + '",shares,EUR,1,1')
    assert [code for _, _, code in issues_of(data)] == ["malformed_csv"]


# ---------------------------------------------------------------- structure
@pytest.mark.parametrize(
    ("data", "expected"),
    [
        (b"", [(0, "", "empty_file")]),
        (b"\xef\xbb\xbf  \n", [(0, "", "empty_file")]),
        (HEADER.encode() + b"\n", [(0, "", "no_rows")]),
        (
            b"trade_date,instrument,asset_kind,currency,proceeds\n1,2,3,4,5\n",
            [(1, "cost", "missing_column")],
        ),
        (csv_of(GOOD, header=HEADER + ",cost"), [(1, "", "duplicate_column")]),
        (csv_of(GOOD + ",x", header=HEADER + ",gain"), [(1, "", "unknown_column")]),
        (csv_of("2025-03-14,A,shares,EUR,1"), [(2, "", "wrong_cell_count")]),
        (csv_of(GOOD + ",1,2"), [(2, "", "wrong_cell_count")]),
        (csv_of('2025-03-14,"A,shares,EUR,1,1'), [(2, "", "malformed_csv")]),
    ],
)
def test_structural_problems(data, expected):
    assert issues_of(data) == expected


def test_header_names_are_case_and_space_insensitive_and_any_order():
    header = " Cost , PROCEEDS,currency,asset_kind,Instrument,trade_date "
    sale = parse_broker_csv(csv_of("1,2,EUR,shares,A,2025-01-02", header=header)).sales[0]
    assert (sale.cost, sale.proceeds, sale.instrument) == (Decimal(1), Decimal(2), "A")


# ---------------------------------------------------------------- amounts and dates
@pytest.mark.parametrize(
    "amount",
    [
        "1e3",
        "1E3",
        "-1",
        "+1",
        "1,5",
        "1 000",
        "1.",
        ".5",
        "NaN",
        "Infinity",
        "0x10",
        "1.123456789",
        "1234567890123456",
        "١٢",
        "1_000",
        "",
    ],
)
def test_amounts_must_be_plain_decimals(amount):
    assert issues_of(csv_of(f'2025-03-14,A,shares,EUR,"{amount}",1')) == [
        (2, "proceeds", "invalid_amount")
    ]
    assert issues_of(csv_of(f'2025-03-14,A,shares,EUR,1,"{amount}"')) == [
        (2, "cost", "invalid_amount")
    ]


def test_zero_and_the_largest_amount_are_accepted():
    sale = parse_broker_csv(csv_of("2025-03-14,A,shares,EUR,0,999999999999999.12345678")).sales[0]
    assert sale.proceeds == 0
    assert sale.cost == Decimal("999999999999999.12345678")


@pytest.mark.parametrize(
    "day",
    [
        "2025-02-30",
        "2025-13-01",
        "14.03.2025",
        "2025/03/14",
        "25-03-14",
        "2025-3-14",
        "",
        "2025-03-14T10:00",
    ],
)
def test_dates_are_iso_and_real(day):
    assert issues_of(csv_of(f"{day},A,shares,EUR,1,1")) == [(2, "trade_date", "invalid_date")]


def test_dates_outside_2000_to_2100_are_refused():
    assert issues_of(csv_of("1999-12-31,A,shares,EUR,1,1")) == [
        (2, "trade_date", "date_out_of_range")
    ]
    assert issues_of(csv_of("2101-01-01,A,shares,EUR,1,1")) == [
        (2, "trade_date", "date_out_of_range")
    ]


# ---------------------------------------------------------------- choices, currency, ISIN
def test_asset_kind_currency_and_codes_are_checked():
    assert issues_of(csv_of("2025-03-14,A,stock,EUR,1,1")) == [(2, "asset_kind", "invalid_choice")]
    assert issues_of(csv_of("2025-03-14,A,Shares,EUR,1,1")) == [(2, "asset_kind", "invalid_choice")]
    assert issues_of(csv_of("2025-03-14,A,shares,eur,1,1")) == [(2, "currency", "invalid_currency")]
    assert issues_of(csv_of("2025-03-14,A,shares,EURO,1,1")) == [
        (2, "currency", "invalid_currency")
    ]
    header = HEADER + ",income_code,regulated_market"
    assert issues_of(csv_of(GOOD + ",501,", header=header)) == [
        (2, "income_code", "invalid_choice")
    ]
    assert issues_of(csv_of(GOOD + ",,maybe", header=header)) == [
        (2, "regulated_market", "invalid_choice")
    ]


def test_every_asset_kind_of_the_rule_pack_is_accepted():
    for kind in ("shares", "government_bonds", "bonds", "derivatives", "other", "crypto", "forex"):
        assert parse_broker_csv(csv_of(f"2025-03-14,A,{kind},EUR,1,1")).sales[0].asset_kind == kind


def test_isin_checksum():
    for good in ("US0378331005", "DE000BAY0017", "GB0002634946"):
        assert isin_checksum_ok(good)
    assert not isin_checksum_ok("US0378331006")
    header = HEADER + ",isin"
    assert issues_of(csv_of(GOOD + ",US0378331006", header=header)) == [(2, "isin", "invalid_isin")]
    assert issues_of(csv_of(GOOD + ",us0378331005", header=header)) == [(2, "isin", "invalid_isin")]
    assert issues_of(csv_of(GOOD + ",SHORT", header=header)) == [(2, "isin", "invalid_isin")]


# ---------------------------------------------------------------- formulas and control characters
@pytest.mark.parametrize(
    "cell", ["=1+1", "+cmd", "-2+3", "@SUM(A1)", "\t=1", "|calc", "%x", " =1+1"]
)
def test_cells_a_spreadsheet_would_run_as_formulas_are_refused(cell):
    assert issues_of(csv_of(f'2025-03-14,"{cell}",shares,EUR,1,1')) == [
        (2, "instrument", "formula_or_control_character")
    ]


def test_formula_in_an_optional_text_column_is_refused_too():
    header = HEADER + ",venue"
    assert issues_of(csv_of(GOOD + ',"=HYPERLINK(1)"', header=header)) == [
        (2, "venue", "formula_or_control_character")
    ]


def test_control_characters_and_line_breaks_inside_a_cell_are_refused():
    assert issues_of(csv_of('2025-03-14,"a\nb",shares,EUR,1,1')) == [
        (2, "instrument", "formula_or_control_character")
    ]
    assert (
        issues_of(csv_of('2025-03-14,"a\x07b",shares,EUR,1,1'))[0][2]
        == "formula_or_control_character"
    )


def test_a_minus_inside_a_name_is_fine():
    assert parse_broker_csv(csv_of("2025-03-14,Alpha-Beta = 2,shares,EUR,1,1")).sales[
        0
    ].instrument == ("Alpha-Beta = 2")


# ---------------------------------------------------------------- errors and privacy
def test_all_problems_of_a_file_are_collected_up_to_the_cap_and_never_echo_values():
    secret = "SECRET-NAME-12345"
    lines = [f"bad-date,{secret},nope,e,x,y"] * 30
    with pytest.raises(BrokerCsvError) as info:
        parse_broker_csv(csv_of(*lines))
    issues = info.value.issues
    assert len(issues) == bc.MAX_ISSUES
    assert {i.column for i in issues} >= {
        "trade_date",
        "asset_kind",
        "currency",
        "proceeds",
        "cost",
    }
    assert secret not in repr(issues)
    assert secret not in str(info.value)


def test_a_file_with_one_bad_row_is_refused_as_a_whole():
    assert issues_of(csv_of(GOOD, "2025-03-14,A,shares,EUR,x,1", GOOD)) == [
        (3, "proceeds", "invalid_amount")
    ]


def test_line_numbers_follow_the_file_including_blank_lines_and_quoted_newlines():
    data = csv_of(GOOD, "", '2025-03-14,"two\nlines",shares,EUR,1,1')
    assert issues_of(data) == [(4, "instrument", "formula_or_control_character")]
