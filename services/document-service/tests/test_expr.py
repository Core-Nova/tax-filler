from decimal import Decimal

import pytest

from docscan.pipeline.expr import ExprError, compare, parse_expr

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


@pytest.mark.parametrize(
    ("op", "a", "b", "tol", "expected"),
    [
        ("<", 1, 1, 1, True), ("<", 1, 2, 0, True), ("<", 3, 1, 1, False), ("<", 2, 1, 1, False),
        ("<=", 2, 1, 1, True), ("<=", 3, 1, 1, False),
        (">=", 1, 2, 1, True), (">=", 1, 3, 1, False), (">=", 1, 2, 0, False),
        (">", 2, 3, 2, True), (">", 1, 2, 1, False), (">", 1, 3, 1, False), (">", 2, 2, 0, False),
        ("==", 1, 2, 1, True), ("==", 1, 3, 1, False),
        ("!=", 1, 2, 1, False), ("!=", 1, 3, 1, True),
    ],
)  # fmt: skip
def test_compare_tolerance_is_slack_in_the_permissive_direction(op, a, b, tol, expected):
    assert compare(op, D(a), D(b), D(tol)) is expected


def test_parse_keeps_the_source_and_leaves_surrounding_blanks_alone():
    e = parse_expr("a == b + 1 ")
    assert (e.source, e.op, e.names) == ("a == b + 1 ", "==", ("a", "b"))


@pytest.mark.parametrize("source", [None, 5, "", "   "])
def test_empty_or_non_text_source_is_an_expression_error(source):
    with pytest.raises(ExprError, match=r"^empty expression$"):
        parse_expr(source)


@pytest.mark.parametrize(
    ("source", "message"),
    [
        ("a + b", r"^'a \+ b': expected a comparison \(==, <=, \.\.\.\), got 'end'$"),
        ("a + b b", r"^'a \+ b b': expected a comparison \(==, <=, \.\.\.\), got 'b'$"),
        ("a == b c", r"^'a == b c': unexpected 'c' \(one comparison only\)$"),
        ("a == $b", r"^'a == \$b': unexpected character '\$'$"),
        ("a == b $", r"^'a == b \$': unexpected character '\$'$"),
        ("a ==", r"^'a ==': unexpected end$"),
        ("(a + b == c", r"^'\(a \+ b == c': missing '\)'$"),
        ("a == )", r"^'a == \)': unexpected '\)'$"),
    ],
)
def test_parse_errors_name_the_source_and_the_offending_token(source, message):
    with pytest.raises(ExprError, match=message):
        parse_expr(source)


def test_evaluation_errors_say_what_went_wrong():
    with pytest.raises(ExprError, match=r"^no value for 'b'$"):
        parse_expr("a == b").evaluate(vals(a="1"))
    with pytest.raises(ExprError, match=r"^arithmetic error in 'a == 1 / b'$"):
        parse_expr("a == 1 / b").sides(vals(a="1", b="0"))
