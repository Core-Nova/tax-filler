from decimal import Decimal

import pytest

from docscan.pipeline.expr import ExprError, parse_expr

D = Decimal


def vals(**kw):
    return {k: D(v) for k, v in kw.items()}


def test_equation_from_template_example():
    e = parse_expr("annual_tax_base == taxable_income - contributions_withheld")
    assert e.names == ("annual_tax_base", "taxable_income", "contributions_withheld")
    ok = vals(annual_tax_base="90.00", taxable_income="100.00", contributions_withheld="10.00")
    assert e.evaluate(ok)
    assert not e.evaluate({**ok, "annual_tax_base": D("90.02")})
    assert e.evaluate({**ok, "annual_tax_base": D("90.01")}, D("0.01"))


def test_inequality_with_decimal_literals_and_precedence():
    e = parse_expr("tax <= base * 0.10 + 0.01")
    assert e.evaluate(vals(tax="10.01", base="100"))
    assert not e.evaluate(vals(tax="10.02", base="100"))
    assert e.evaluate(vals(tax="10.02", base="100"), D("0.01"))  # tolerance is slack


def test_parentheses_division_and_unary_minus():
    e = parse_expr("taxable == gross * (100 - pct) / 100")
    assert e.evaluate(vals(taxable="75", gross="100", pct="25"))
    assert parse_expr("-a + 5 == 0").evaluate(vals(a="5"))


def test_decimals_are_exact():
    assert parse_expr("a + b == c").evaluate(vals(a="0.1", b="0.2", c="0.3"))


@pytest.mark.parametrize(
    ("op", "a", "b", "expected"),
    [
        ("<", "1", "2", True),
        ("<", "2", "2", False),
        (">=", "2", "2", True),
        (">", "3", "2", True),
        ("!=", "1", "2", True),
        ("!=", "2", "2", False),
    ],
)
def test_all_comparison_operators(op, a, b, expected):
    assert parse_expr(f"x {op} y").evaluate(vals(x=a, y=b)) is expected


@pytest.mark.parametrize(
    "bad",
    [
        "__import__('os').system('x') == 1",
        "a.real == 1",
        "f(1) == 1",
        "a[0] == 1",
        "a ** 2 == 4",
        "a == b == c",
        "a == 'text'",
        "a if b else c",
        "a",
        "a ==",
        "== b",
        "(a + b == c",
        "a + == b",
        "a == b; import os",
        "a == b and c == d",
        "lambda: 1 == 1",
        "",
        "   ",
        "1e3 == a",
        "a == 0x10",
    ],
)
def test_refuses_anything_else(bad):
    with pytest.raises(ExprError):
        parse_expr(bad)


def test_unknown_name_and_division_by_zero_are_errors_at_evaluation():
    with pytest.raises(ExprError):
        parse_expr("a == b").evaluate(vals(a="1"))
    with pytest.raises(ExprError):
        parse_expr("a == 1 / b").evaluate(vals(a="1", b="0"))
