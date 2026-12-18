"""parse_amount: decimal marks, thousands separators, signs and currency text (money is Decimal)."""

import pytest

from docscan.pipeline.numbers import parse_amount


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("1234", "1234.00"),  # no separator at all
        ("5,00 лв.", "5.00"),  # a trailing currency dot is not a decimal mark
        ("лв. 5,00", "5.00"),
        ("1 234,56", "1234.56"),
        ("1\u00a0234,56", "1234.56"),  # no-break space between thousands
        ("1.234,56", "1234.56"),
        ("1,234.56", "1234.56"),
        ("1 234 567,89 EUR", "1234567.89"),
        ("1,234,567", "1234567.00"),  # a repeated separator is a thousands mark
        ("1.234.567", "1234567.00"),
        ("1,2.3,4", "1234.00"),  # the last separator repeats earlier ones, comma last
        ("1.2,3.4", "1234.00"),  # ... and dot last
        ("0,05", "0.05"),
        ("-5,00", "-5.00"),
        ("−5,00", "-5.00"),  # the Unicode minus sign
        (" -5,00 лв.", "-5.00"),
        ("\u00a0\u22125,00", "-5.00"),  # no-break space before the sign
        ("5,5", "5.50"),
        ("5,555", "5.56"),  # one separator is always a decimal mark, rounded half-even to cents
        ("12,345.5", "12345.50"),
    ],
)
def test_parse_amount(raw, expected):
    assert parse_amount(raw) == expected


@pytest.mark.parametrize("raw", ["", "   ", "лв.", ",", ".", ",.,", "abc"])
def test_parse_amount_without_digits_is_none(raw):
    assert parse_amount(raw) is None


@pytest.mark.xfail(
    strict=True,
    reason="found by TP06: the leading decimal mark is stripped with the currency dots, so ',50' "
    "reads as 50.00 instead of 0.50 (numbers.py strips ',.' from both ends first); reported",
)
@pytest.mark.parametrize("raw", [",50", ".50", "лв. ,50"])
def test_a_leading_decimal_mark_is_read_as_zero_point(raw):
    assert parse_amount(raw) == "0.50"
