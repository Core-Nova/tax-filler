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
    assert out[0].status == "failed"
    assert out[0].on_fail == "reject"
    assert out[0].left == "10.00"
    assert out[0].right == "10.50"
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
    assert out[0].status == "passed"
    assert not out[0].corroborating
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
    assert out[0].status == "passed"
    assert not out[0].corroborating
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
    assert out[0].status == "failed"
    assert fields["a"].confidence < 0.9
    for value in (False, None):
        out, fields = _conditional(value)
        assert out[0].status == "skipped"
        assert "main" in out[0].message
        assert fields["a"].confidence == 0.99
        assert fields["a"].checks == []


def test_one_unit_of_tolerance_absorbs_the_cut_of_row_17():
    fields = {"a": fr("a", "1245.60"), "b": fr("b", "1244.83")}
    data = {**GOOD, "checks": [{"name": "t", "expr": "a <= b", "tolerance": 1}]}
    assert run_checks(parse_template(data), fields)[0].status == "passed"


def test_outcome_dict_carries_every_key_of_a_passed_and_a_skipped_check():
    fields = {"a": fr("a", "10.00"), "b": fr("b", "9.00")}
    passed = run_checks(template(on_fail="reject"), fields)[0]
    assert passed.to_dict() == {
        "name": "chk", "status": "passed", "fields": ["a", "b"], "on_fail": "reject",
        "left": "10.00", "right": "10.00", "message": "",
    }  # fmt: skip
    skipped = run_checks(template(), {"a": fr("a", "10.00")})[0]
    assert skipped.to_dict() == {
        "name": "chk", "status": "skipped", "fields": ["a", "b"], "on_fail": "flag",
        "left": None, "right": None, "message": "a field used by this check has no value",
    }  # fmt: skip


def test_a_skipped_check_keeps_its_name_fields_action_and_kind():
    fields = {"a": fr("a", "10.00")}
    eq = run_checks(template(on_fail="reject"), fields)[0]
    assert (eq.name, eq.fields, eq.on_fail, eq.corroborating) == ("chk", ("a", "b"), "reject", True)
    assert eq.corroborating is True
    le = run_checks(template(expr="a <= b"), fields)[0]
    assert le.corroborating is False


def test_a_failed_check_names_itself_and_keeps_its_kind():
    fields = {"a": fr("a", "10.00"), "b": fr("b", "1.00")}
    out = run_checks(template(), fields)[0]
    assert (out.name, out.status, out.corroborating) == ("chk", "failed", False)


def test_skip_messages_say_why():
    zero = run_checks(template(expr="a == 1 / b"), {"a": fr("a", "1.00"), "b": fr("b", "0")})[0]
    assert zero.message == "arithmetic error in 'a == 1 / b'"


def test_failed_confidence_is_cut_to_four_decimals():
    fields = {"a": fr("a", "10.00", conf=0.123457), "b": fr("b", "1.00", conf=0.99)}
    run_checks(template(), fields)
    assert fields["a"].confidence == 0.0741  # 0.123457 * 0.6 = 0.0740742
    assert fields["b"].confidence == 0.594


def test_any_of_passes_when_one_comparison_holds_and_ignores_those_without_values():
    fields = GOOD["fields"] | {"d": {"anchor": "Сума Г", "type": "money"}}
    check = {"name": "chk", "any_of": ["a == d", "a == b", "a == b * 2"], "tolerance": 0}
    tpl = parse_template(GOOD | {"fields": fields, "checks": [check]})
    got = {"a": fr("a", "10.00"), "b": fr("b", "5.00")}
    out = run_checks(tpl, got)
    assert [(o.status, o.fields, o.right) for o in out] == [("passed", ("a", "b"), "10.00")]
    got = {"a": fr("a", "10.00"), "b": fr("b", "6.00"), "d": fr("d", "10.00")}
    assert run_checks(tpl, got)[0].fields == ("a", "d")
    assert got["b"].checks == []
    assert run_checks(tpl, {"a": fr("a", "1.00"), "b": fr("b", "6.00")})[0].status == "failed"
    assert run_checks(tpl, {"a": fr("a", "1.00")})[0].status == "skipped"


def test_dates_count_as_days_and_digit_text_as_a_number():
    fields = {
        "from": {"anchor": "От", "type": "date"},
        "to": {"anchor": "До", "type": "date"},
        "days": {"anchor": "Дни", "type": "text", "ocr": {"psm": 7, "whitelist": "0123456789"}},
    }
    check = {"name": "chk", "expr": "days == to - from + 1", "tolerance": 0}
    tpl = parse_template(GOOD | {"fields": fields, "checks": [check]})
    got = {
        "from": fr("from", "2026-02-27", typ="date"),
        "to": fr("to", "2026-03-02", typ="date"),
        "days": fr("days", "4", typ="text"),
    }
    assert run_checks(tpl, got)[0].status == "passed"
    got["to"] = fr("to", "2026-02-30", typ="date")  # not a day: nothing to count with
    assert run_checks(tpl, got)[0].status == "skipped"
