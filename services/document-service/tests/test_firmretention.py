"""Retention rules of firm files (AF11): data in rules/<CC>/v<N>.yaml, a day computed from them."""

from datetime import date

import pytest

from docscan.firm.model import KINDS
from docscan.firmretention import load_rules
from docscan.firmretention.rules import RetentionRulesError, parse


def test_every_firm_kind_has_a_bulgarian_rule_marked_for_verification():
    rules = load_rules("BG")
    assert rules.label == "BG-1"
    assert set(rules.rules) == set(KINDS)
    assert all(
        r.verify and r.basis for r in rules.rules.values()
    )  # [verify]: secondary sources only


def test_the_day_a_file_may_go_is_the_end_of_year_plus_years():
    rules = load_rules("BG")
    assert rules.keep_until("payroll", 2026) == date(2076, 12, 31)
    assert rules.keep_until("sales_invoices", 2022) == date(
        2033, 12, 31
    )  # DOPK: 5 years after limitation
    assert rules.keep_until("other", 2026) == date(2029, 12, 31)


def test_held_until_the_last_day_inclusive_and_never_without_a_rule():
    rules = load_rules("BG")
    assert rules.held("other", 2020, date(2023, 12, 31))
    assert not rules.held("other", 2020, date(2024, 1, 1))
    assert rules.keep_until(None, 2026) is None and not rules.held(None, 2026, date(2026, 1, 1))
    assert rules.keep_until("nonsense", 2026) is None


def test_a_country_without_rules_holds_nothing():
    xt = load_rules("XT")
    assert xt.rules == {} and not xt.held("payroll", 2026, date(2026, 6, 1))


@pytest.mark.parametrize(
    "text",
    [
        "version: 1",
        "kinds: {other: {years: -1}}",
        "kinds: {other: {years: true}}",
        "kinds: {other: {}}",
    ],
)
def test_malformed_rules_are_refused(text):
    with pytest.raises(RetentionRulesError):
        parse(text, "BG")
