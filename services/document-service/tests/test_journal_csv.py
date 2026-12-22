"""AF41: the neutral journal CSV ``taxfiller.journal.v1``: the layout, decimals, delimiters and BOM,
and every refusal. Pure, no infrastructure. Every account, document number and EIK is made up (the
EIKs only pass the checksum)."""

from __future__ import annotations

import hashlib
from datetime import date
from decimal import Decimal

import pytest

from docscan.firm import journal_csv
from docscan.firm.journal_csv import (
    LAYOUT,
    JournalCsvError,
    parse_journal_csv,
    plain_eik,
)
from docscan_bg.identifiers import is_valid_eik

HEADER = "entry_date,document_number,debit_account,credit_account,amount,currency"


def made_up_eik(stem: str = "20230042") -> str:
    """A 9-digit identifier of no company: the stem plus the check digit that makes it pass."""
    return next(stem + str(d) for d in range(10) if is_valid_eik(stem + str(d)))


def wrong_eik(stem: str = "20230042") -> str:
    return next(stem + str(d) for d in range(10) if not is_valid_eik(stem + str(d)))


def csv_bytes(*rows: str, header: str = HEADER, sep: str = ",", end: str = "\n") -> bytes:
    lines = [header.replace(",", sep), *(r.replace(",", sep) for r in rows)]
    return (end.join(lines) + end).encode("utf-8")


ROW = "2026-03-01,INV-1,411,702,120.50,EUR"


def codes(data: bytes, **kw) -> list[tuple[int, str, str]]:
    with pytest.raises(JournalCsvError) as caught:
        parse_journal_csv(data, **kw)
    return [(i.row, i.column, i.code) for i in caught.value.issues]


def test_a_valid_file_gives_lines_totals_dates_and_accounts():
    data = csv_bytes(ROW, "2026-01-15,INV-2,411,703,0.10,EUR", "2026-02-02,BANK-7,503,411,0.20,EUR")
    parsed = parse_journal_csv(data)
    assert LAYOUT == "taxfiller.journal.v1"
    assert len(parsed.lines) == 3
    assert parsed.lines[0].row == 2
    assert parsed.lines[0].amount == Decimal("120.50")
    assert isinstance(parsed.lines[0].amount, Decimal)
    assert parsed.total == Decimal("120.80")  # 0.10 + 0.20 is exact: never a float
    assert parsed.currency == "EUR"
    assert (parsed.date_from, parsed.date_to) == (date(2026, 1, 15), date(2026, 3, 1))
    assert parsed.source_accounts() == ["411", "503", "702", "703"]
    assert parsed.sha256 == hashlib.sha256(data).hexdigest()
    assert parsed.size == len(data)
    assert parsed.lines[0].counterparty_eik is None
    assert parsed.lines[0].description is None


@pytest.mark.parametrize(
    "data",
    [
        csv_bytes(ROW, sep=";"),
        b"\xef\xbb\xbf" + csv_bytes(ROW),  # a BOM
        csv_bytes(ROW, end="\r\n"),
        csv_bytes(ROW, sep=";", end="\r\n"),
        csv_bytes("2026-03-01,INV-1,411,702,120.5,EUR"),
    ],
    ids=["semicolon", "bom", "crlf", "semicolon-crlf", "one-decimal"],
)
def test_delimiters_line_ends_and_the_bom_read_the_same(data):
    parsed = parse_journal_csv(data)
    assert parsed.lines[0].amount == Decimal("120.5")
    assert parsed.lines[0].debit_account == "411"


def test_the_header_is_case_and_space_insensitive_in_any_order_with_optional_columns():
    eik = made_up_eik()
    header = (
        " Currency ,AMOUNT,credit_account,debit_account,document_number,entry_date,description,"
        "counterparty_eik"
    )
    row = f'EUR,15.00,702,411.01/A-2,"INV, 9",2026-04-30,Office rent,{eik}'
    parsed = parse_journal_csv(csv_bytes(row, header=header), is_valid_eik)
    line = parsed.lines[0]
    assert line.debit_account == "411.01/A-2"
    assert line.document_number == "INV, 9"
    assert line.counterparty_eik == eik
    assert line.description == "Office rent"


def test_a_thirteen_digit_eik_and_the_fallback_rule():
    branch = made_up_eik() + "0000"
    branch = next(branch[:12] + str(d) for d in range(10) if is_valid_eik(branch[:12] + str(d)))
    header = HEADER + ",counterparty_eik"
    parsed = parse_journal_csv(csv_bytes(ROW + f",{branch}", header=header), is_valid_eik)
    assert parsed.lines[0].counterparty_eik == branch
    # without a country rule only the shape is checked
    assert plain_eik(wrong_eik())
    assert not plain_eik("12345678")
    parse_journal_csv(csv_bytes(ROW + f",{wrong_eik()}", header=header))


def test_blank_lines_are_skipped_and_rows_keep_their_file_line():
    parsed = parse_journal_csv(csv_bytes("", ROW, "", "2026-03-02,INV-3,411,702,1,EUR"))
    assert [line.row for line in parsed.lines] == [3, 5]


@pytest.mark.parametrize(
    ("data", "code"),
    [
        (b"\xff\xfe" + HEADER.encode("utf-16-le"), "encoding_not_utf8"),
        ((HEADER + "\n2026-03-01,Ф-1,411,702,1,EUR\n").encode("cp1251"), "encoding_not_utf8"),
        (csv_bytes(ROW).replace(b"INV", b"I\x00V"), "binary_content"),
        (b"", "empty_file"),
        (b" \n \n", "empty_file"),
        (b"entry_date\n2026-03-01\n", "unknown_delimiter"),
        (b"entry_date,document_number;debit_account\n", "ambiguous_delimiter"),
        (csv_bytes(), "no_rows"),
        (csv_bytes('2026-03-01,"INV-1,411,702,1,EUR'), "malformed_csv"),
    ],
    ids=["utf16", "cp1251", "nul", "empty", "blank", "no-delimiter", "two-delimiters", "no-rows",
         "open-quote"],
)  # fmt: skip
def test_the_whole_file_is_refused(data, code):
    assert codes(data)[0][2] == code


def test_size_rows_and_columns_are_limited(monkeypatch):
    monkeypatch.setattr(journal_csv, "MAX_BYTES", 100)
    assert codes(csv_bytes(ROW, ROW))[0][2] == "file_too_large"
    monkeypatch.setattr(journal_csv, "MAX_BYTES", 5 * 1024 * 1024)
    monkeypatch.setattr(journal_csv, "MAX_ROWS", 2)
    assert codes(csv_bytes(ROW, ROW, ROW))[0][2] == "too_many_rows"
    wide = HEADER + "," + ",".join(f"x{n}" for n in range(15))
    assert codes(csv_bytes(ROW, header=wide)) == [(1, "", "too_many_columns")]


@pytest.mark.parametrize(
    ("header", "issue"),
    [
        (HEADER + ",note", (1, "", "unknown_column")),
        (HEADER + ",amount", (1, "", "duplicate_column")),
        (HEADER.replace(",amount", ""), (1, "amount", "missing_column")),
    ],
)  # fmt: skip
def test_the_header_names_exactly_the_layout(header, issue):
    assert codes(csv_bytes("2026-03-01,INV-1,411,702,EUR", header=header)) == [issue]


@pytest.mark.parametrize(
    ("row", "column", "code"),
    [
        ("2026-02-30,INV-1,411,702,1,EUR", "entry_date", "invalid_date"),
        ("01.03.2026,INV-1,411,702,1,EUR", "entry_date", "invalid_date"),
        ("1999-12-31,INV-1,411,702,1,EUR", "entry_date", "date_out_of_range"),
        ("2026-03-01,,411,702,1,EUR", "document_number", "required"),
        ("2026-03-01,=SUM(A1),411,702,1,EUR", "document_number", "formula_or_control_character"),
        ("2026-03-01,+359,411,702,1,EUR", "document_number", "formula_or_control_character"),
        ("2026-03-01,@cmd,411,702,1,EUR", "document_number", "formula_or_control_character"),
        ("2026-03-01," + "N" * 65 + ",411,702,1,EUR", "document_number", "too_long"),
        ("2026-03-01,INV-1,,702,1,EUR", "debit_account", "required"),
        ("2026-03-01,INV-1,-411,702,1,EUR", "debit_account", "invalid_account"),
        ("2026-03-01,INV-1,411 1,702,1,EUR", "debit_account", "invalid_account"),
        ("2026-03-01,INV-1,сметка,702,1,EUR", "debit_account", "invalid_account"),
        ("2026-03-01,INV-1,411," + "7" * 33 + ",1,EUR", "credit_account", "invalid_account"),
        ("2026-03-01,INV-1,411,411,1,EUR", "credit_account", "same_account"),
        ("2026-03-01,INV-1,411,702,-1,EUR", "amount", "invalid_amount"),
        ('2026-03-01,INV-1,411,702,"1,50",EUR', "amount", "invalid_amount"),
        ("2026-03-01,INV-1,411,702,1e3,EUR", "amount", "invalid_amount"),
        ("2026-03-01,INV-1,411,702,1.005,EUR", "amount", "invalid_amount"),
        ("2026-03-01,INV-1,411,702,١٢,EUR", "amount", "invalid_amount"),
        ("2026-03-01,INV-1,411,702,NaN,EUR", "amount", "invalid_amount"),
        ("2026-03-01,INV-1,411,702,0.00,EUR", "amount", "zero_amount"),
        ("2026-03-01,INV-1,411,702,1,eur", "currency", "invalid_currency"),
        ("2026-03-01,INV-1,411,702,1,EURO", "currency", "invalid_currency"),
    ],
)  # fmt: skip
def test_each_cell_is_checked(row, column, code):
    assert codes(csv_bytes(row)) == [(2, column, code)]


def test_formula_and_control_characters_in_the_description_are_refused():
    header = HEADER + ",description"
    for text in ("=1+1", "-2", "%x", "|cmd", '"a\nb"', "@x"):
        issues = codes(csv_bytes(f"{ROW},{text}", header=header))
        assert issues[0][1:] == ("description", "formula_or_control_character"), text
    long = codes(csv_bytes(f"{ROW},{'d' * 201}", header=header))
    assert long == [(2, "description", "too_long")]


def test_an_eik_must_pass_the_checksum_of_the_country_rule():
    header = HEADER + ",counterparty_eik"
    for value in (wrong_eik(), "1234567890", "12345678A", "BG" + made_up_eik()):
        issues = codes(csv_bytes(f"{ROW},{value}", header=header), eik_valid=is_valid_eik)
        assert issues == [(2, "counterparty_eik", "invalid_eik")], value


def test_mixed_currencies_are_refused_and_nothing_is_converted():
    issues = codes(
        csv_bytes(ROW, "2026-03-02,INV-2,411,702,10,BGN", "2026-03-03,INV-3,411,702,1,EUR")
    )
    assert issues == [(3, "currency", "mixed_currencies")]


def test_a_row_with_the_wrong_number_of_cells_is_refused():
    assert codes(csv_bytes(ROW + ",extra")) == [(2, "", "wrong_cell_count")]


def test_problems_are_capped_and_never_carry_cell_text():
    secret = "SECRET-DOC-77"
    rows = [f"2026-13-01,{secret},411,702,1,EUR" for _ in range(80)]
    with pytest.raises(JournalCsvError) as caught:
        parse_journal_csv(csv_bytes(*rows))
    assert len(caught.value.issues) == journal_csv.MAX_ISSUES
    assert secret not in str(caught.value)
    assert all(secret not in f"{i.column}{i.code}" for i in caught.value.issues)
