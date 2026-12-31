"""Retention rules of firm files (AF11): data in rules/<CC>/v<N>.yaml, a day computed from them."""

from datetime import date

import pytest

from docscan.firm.model import KINDS
from docscan.firmretention import ENTITY, KIND, EntityRetention, effective, load_rules
from docscan.firmretention.rules import RetentionRulesError, parse


def test_every_firm_kind_has_a_bulgarian_rule_marked_for_verification():
    rules = load_rules("BG")
    assert rules.label == "BG-2"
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
    assert rules.keep_until("other", 2026) == date(2031, 12, 31)  # DOPK chl. 38 al. 1 t. 4


def test_held_until_the_last_day_inclusive_and_never_without_a_rule():
    rules = load_rules("BG")
    assert rules.held("other", 2020, date(2025, 12, 31))
    assert not rules.held("other", 2020, date(2026, 1, 1))
    assert rules.keep_until(None, 2026) is None
    assert not rules.held(None, 2026, date(2026, 1, 1))
    assert rules.keep_until("nonsense", 2026) is None


def test_version_2_changes_only_the_other_files_from_three_years_to_five():
    before, after = load_rules("BG", 1), load_rules("BG", 2)
    changed = {k for k in after.rules if after.rules[k] != before.rules[k]}
    assert changed == {"other"}
    assert (before.rules["other"].years, after.rules["other"].years) == (3, 5)
    assert after.rules["other"].basis[0] == "DOPK-38-1-4"


def test_a_country_without_rules_holds_nothing():
    xt = load_rules("XT")
    assert xt.rules == {}
    assert not xt.held("payroll", 2026, date(2026, 6, 1))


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


# ---------------------------------------------------------------- per entity (AF28)
def test_without_a_setting_or_a_period_the_kind_rule_stays():
    rules = load_rules("BG")
    plain = effective(rules, "other", 2026, None)
    assert (plain.keep_until, plain.source, plain.legal_hold) == (date(2031, 12, 31), KIND, False)
    closed_only = effective(rules, "other", 2026, EntityRetention(closed_on=date(2027, 3, 1)))
    assert closed_only.keep_until == date(2031, 12, 31)
    assert closed_only.source == KIND


def test_the_entity_period_replaces_the_kind_rule_and_counts_from_the_closure_year():
    rules = load_rules("BG")
    closed = EntityRetention(closed_on=date(2030, 6, 30), keep_years=5)
    assert effective(rules, "payroll", 2026, closed).keep_until == date(2035, 12, 31)
    assert effective(rules, "payroll", 2026, closed).source == ENTITY
    # a file dated after the closure counts from its own year
    assert effective(rules, None, 2032, closed).keep_until == date(2037, 12, 31)
    open_ended = EntityRetention(keep_years=0)
    assert effective(rules, "payroll", 2026, open_ended).keep_until == date(2026, 12, 31)


def test_a_legal_hold_keeps_a_file_whatever_the_day():
    rules = load_rules("BG")
    hold = effective(rules, None, 2001, EntityRetention(legal_hold=True))
    assert hold.keep_until is None
    assert hold.held(date(2099, 1, 1))
    assert not effective(rules, None, 2001, None).held(date(2026, 1, 1))
    lapsed = effective(rules, "other", 2001, EntityRetention(keep_years=1))
    assert lapsed.held(date(2002, 12, 31))
    assert not lapsed.held(date(2003, 1, 1))
