from decimal import Decimal

from docscan.checks import corroborated_fields, run_checks
from docscan.extract import FieldResult
from docscan.templates import parse_template

from .test_templates import GOOD


def fr(key, value, conf=0.99, typ="money"):
    return FieldResult(key, typ, value, value, conf, 0, None, [])


def template(expr="a == b + 1", tol=0.01, on_fail="flag"):
    return parse_template(
        {**GOOD, "checks": [{"name": "chk", "expr": expr, "tolerance": tol, "on_fail": on_fail}]}
    )


def test_passing_check_annotates_fields_and_corroborates_equalities():
    fields = {"a": fr("a", "10.00"), "b": fr("b", "9.00")}
    out = run_checks(template(), fields)
    assert [o.status for o in out] == ["passed"]
    assert fields["a"].checks == [{"name": "chk", "status": "passed"}]
    assert fields["a"].confidence == 0.99
    assert corroborated_fields(out) == {"a", "b"}


def test_failing_check_flags_every_involved_field():
    fields = {"a": fr("a", "10.00"), "b": fr("b", "9.50")}
    out = run_checks(template(on_fail="reject"), fields)
    assert out[0].status == "failed" and out[0].on_fail == "reject"
    assert out[0].left == "10.00" and out[0].right == "10.50"
    assert all(f.confidence < 0.9 and f.checks[-1]["status"] == "failed" for f in fields.values())
    assert corroborated_fields(out) == set()


def test_tolerance_is_honoured():
    fields = {"a": fr("a", "10.01"), "b": fr("b", "9.00")}
    assert run_checks(template(tol=0.01), fields)[0].status == "passed"
    fields = {"a": fr("a", "10.02"), "b": fr("b", "9.00")}
    assert run_checks(template(tol=0.01), fields)[0].status == "failed"


def test_missing_or_non_numeric_value_skips_instead_of_failing():
    out = run_checks(template(), {"a": fr("a", "10.00")})
    assert out[0].status == "skipped"
    out = run_checks(template(), {"a": fr("a", "10.00"), "b": fr("b", "oops")})
    assert out[0].status == "skipped"


def test_inequality_checks_do_not_corroborate():
    fields = {"a": fr("a", "1.00"), "b": fr("b", "9.00")}
    out = run_checks(template(expr="a <= b"), fields)
    assert out[0].status == "passed" and not out[0].corroborating
    assert corroborated_fields(out) == set()


def test_division_by_zero_is_skipped_not_crashed():
    fields = {"a": fr("a", "1.00"), "b": fr("b", "0")}
    out = run_checks(template(expr="a == 1 / b"), fields)
    assert out[0].status == "skipped"


def test_decimal_values_roundtrip():
    fields = {"a": fr("a", "0.30"), "b": fr("b", "-0.70")}
    assert run_checks(template(), fields)[0].status == "passed"
    assert Decimal(fields["a"].value) == Decimal("0.30")
