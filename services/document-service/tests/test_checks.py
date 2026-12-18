from decimal import Decimal

from docscan.pipeline.checks import corroborated_fields, run_checks
from docscan.pipeline.extract import FieldResult
from docscan.pipeline.templates import parse_template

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


def test_an_equality_that_holds_only_within_tolerance_passes_but_does_not_corroborate():
    # Q11a: a row read without its cents (66466.00 for 66466.47) passed a tolerance of 1 and was
    # then reported with high confidence
    fields = {"a": fr("a", "66466.00"), "b": fr("b", "66465.47")}
    out = run_checks(template(tol=1), fields)
    assert out[0].status == "passed" and not out[0].corroborating
    assert corroborated_fields(out) == set()
    fields = {"a": fr("a", "66466.47"), "b": fr("b", "66465.47")}
    assert corroborated_fields(run_checks(template(tol=1), fields)) == {"a", "b"}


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


def _conditional(when_value):
    data = {
        **GOOD,
        "fields": {**GOOD["fields"], "main": {"anchor": "Основен", "type": "checkbox"}},
        "checks": [{"name": "chk", "expr": "a == b + 1", "tolerance": 1, "when": "main"}],
    }
    fields = {"a": fr("a", "10.00"), "b": fr("b", "5.00")}
    if when_value is not None:
        fields["main"] = fr("main", when_value, typ="checkbox")
    return run_checks(parse_template(data), fields), fields


def test_a_check_with_when_runs_only_when_the_box_is_ticked():
    out, fields = _conditional(True)
    assert out[0].status == "failed" and fields["a"].confidence < 0.9
    for value in (False, None):
        out, fields = _conditional(value)
        assert out[0].status == "skipped" and "main" in out[0].message
        assert fields["a"].confidence == 0.99 and fields["a"].checks == []


def test_one_unit_of_tolerance_absorbs_the_cut_of_row_17():
    fields = {"a": fr("a", "1245.60"), "b": fr("b", "1244.83")}
    data = {**GOOD, "checks": [{"name": "t", "expr": "a <= b", "tolerance": 1}]}
    assert run_checks(parse_template(data), fields)[0].status == "passed"
