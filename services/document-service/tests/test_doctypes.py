"""TX05: the registry of document types is data, checked when it is loaded, and agrees with the
scan templates, the firm sorter, the firm-file retention rules and the document catalogue skill."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

from docscan.doctypes import (
    DocTypeRegistry,
    RegistryError,
    load_registry,
    parse,
    types_with_consent,
)
from docscan.firm.model import KINDS
from docscan.firmretention import load_rules
from docscan.firmsort.rules import rules_path
from docscan.pipeline.packs import country_templates

SKILLS = Path(__file__).resolve().parents[3] / "skills" / "tax-law" / "bg"
RETIRED = {"sb_45_4", "parent_declaration"}


@pytest.fixture(scope="module")
def registry() -> DocTypeRegistry:
    return load_registry("BG", KINDS)


def _catalogue() -> dict[str, list[str]]:
    """The rows of sections 1 to 16 of the document catalogue: key -> cells."""
    text = (SKILLS / "document-catalogue" / "SKILL.md").read_text(encoding="utf-8")
    tables = text[: text.index("\n## 17.")]
    rows = (line.strip().strip("|").split("|") for line in tables.splitlines()
            if line.startswith("| `"))  # fmt: skip
    return {re.findall(r"`([a-z0-9_]+)`", cells[0])[0]: cells for cells in rows}


def test_every_type_of_the_catalogue_that_is_not_retired_is_registered(registry):
    catalogue = _catalogue()
    assert {t.key for t in registry.types} == set(catalogue) - RETIRED
    assert len(registry.types) == 212
    assert len(registry.groups) == 16


def test_a_row_the_catalogue_marks_is_marked_here(registry):
    catalogue = _catalogue()
    marked = {key for key, cells in catalogue.items() if "[verify]" in cells[3]} - RETIRED
    assert {t.key for t in registry.types if t.verify} == marked


def test_sensitivity_and_use_follow_the_catalogue(registry):
    names = {"biz": "business", "pers": "personal", "third": "third_party", "spec": "special"}
    catalogue = _catalogue()
    for t in registry.types:
        cells = catalogue[t.key]
        assert t.sensitivity == names[cells[9].strip()], t.key
        assert t.use == ("data" if cells[8].strip().startswith("D") else "evidence"), t.key


def test_a_type_is_scanned_exactly_when_a_template_reads_it(registry):
    templates = {t.doc_type for t in country_templates("BG")}
    assert {t.key for t in registry.types if t.state == "scanned"} == templates


def test_the_sorter_and_the_registry_agree_on_types_and_kinds(registry):
    rules = yaml.safe_load(rules_path("BG").read_text(encoding="utf-8"))["doc_types"]
    for key, rule in rules.items():
        found = registry.get(key)
        assert found is not None, key
        assert set(rule["kinds"]) == set(found.kinds), key
    known = {registry.get(key).key for key in rules}
    # `sorted` covers the types a more general rule places (an NRA act is sorted as nra_letter)
    general = {"contract": "contracts", "nra_letter": "nra_letters"}
    for t in registry.types:
        if t.state == "sorted" and t.key not in known:
            # the general rule still puts an employment contract among the contracts
            assert set(t.kinds) & {*general.values(), "payroll"}, t.key


def test_payroll_sheet_is_the_payroll_of_the_templates(registry):
    assert registry.get("payroll_sheet") is registry.get("payroll")
    assert registry.get("payroll").key == "payroll"
    assert registry.get("nothing_like_it") is None


def test_employment_papers_take_the_longer_retention_and_a_kind_that_keeps_them(registry):
    """The insurance code asks 50 years, the kind `contracts` keeps 11: the longer one wins."""
    kinds = load_rules("BG")
    for key in ("payroll", "employment_contract", "employment_amendment", "termination_order"):
        t = registry.get(key)
        assert (t.retention.years, t.retention.verify) == (50, True), key
        assert kinds.rule_for(t.kinds[0]).years >= 50, key


def test_every_period_is_marked_and_names_its_basis(registry):
    assert {t.retention.years for t in registry.types} == {3, 5, 11, 50, None}
    for t in registry.types:
        assert t.retention.verify, t.key
        assert t.retention.basis or t.retention.years is None, t.key


def test_what_a_type_feeds_exists_in_the_service_catalogue(registry):
    text = (SKILLS / "service-catalogue" / "SKILL.md").read_text(encoding="utf-8")
    services = set(re.findall(r"^### `([a-z0-9_]+)`", text, re.MULTILINE))
    assert {s for t in registry.types for s in t.feeds.services} <= services
    forms = {f for t in registry.types for f in t.feeds.forms}
    assert forms <= {f"2001-{n}" for n in range(1, 11)}


def test_only_papers_that_prove_a_disability_are_kept_with_the_health_consent(registry):
    marked = {t.key for t in registry.types if t.consent == "health_data"}
    assert marked == {"telk_decision", "disability_child_document"}
    assert {t.consent for t in registry.types} == {None, "health_data"}
    assert all(registry.get(key).sensitivity == "special" for key in marked)
    assert types_with_consent("health_data", KINDS) == marked
    assert types_with_consent("another_purpose", KINDS) == frozenset()


def test_health_papers_say_that_the_diagnosis_is_not_read(registry):
    for key in ("sick_note", "telk_decision"):
        t = registry.get(key)
        assert t.sensitivity == "special"
        assert "никога диагнозата" in t.help["bg"]
        assert "never the diagnosis" in t.help["en"]


def test_texts_are_plain_and_in_their_own_language(registry):
    for t in registry.types:
        for lang, text in t.help.items():
            assert text.endswith("."), (t.key, lang)
        assert re.search("[а-я]", t.help["bg"]), t.key
        assert not re.search("[а-яА-Я]", t.help["en"] + t.title["en"]), t.key


def test_select_by_group_and_kind(registry):
    letters = registry.select(group="authority_letters", kind="nra_letters")
    assert letters
    assert {t.group for t in letters} == {"authority_letters"}
    assert registry.select() == list(registry.types)
    assert "credit_note" in {t.key for t in registry.select(kind="sales_invoices")}


def test_a_country_without_a_file_has_an_empty_registry():
    empty = load_registry("ZZ", KINDS)
    assert (empty.version, empty.types) == (0, ())


GOOD = """
country: XT
groups: [{ key: a, title: { bg: А, en: A } }]
retentions: { r: { years: 5, basis: [x] } }
types:
  - docType: paper
    title: { bg: Документ, en: Paper }
    help: { bg: Документ., en: Paper. }
    group: a
    use: data
    sensitivity: business
    retention: r
    kinds: [other]
    state: listed
"""


def test_a_minimal_registry_parses_and_is_verify_by_default():
    found = parse(GOOD, "XT", KINDS)
    assert found.version == 1
    assert found.types[0].retention.verify is True
    assert found.types[0].feeds.services == ()


SECOND = GOOD[GOOD.index("  - docType") :]


@pytest.mark.parametrize(
    ("old", "new", "message"),
    [
        ("country: XT", "country: BG", "country"),
        ("types:\n", "kinds:\n", "types is required"),
        ("retentions: {", "keep: {", "retentions is required"),
        ("groups: [{ key: a, title: { bg: А, en: A } }]", "groups: []", "groups is required"),
        ("docType: paper", "docType: Paper-1", "docType"),
        ("help: { bg: Документ., en: Paper. }", "help: { bg: Документ. }", "paper.help"),
        ("en: Paper. }", "en: ' ' }", "paper.help"),
        ("en: Paper. }", f"en: {'x' * 201} }}", "paper.help"),
        ("group: a", "group: b", "group must be one of"),
        ("use: data", "use: maybe", "use must be one of"),
        ("sensitivity: business", "sensitivity: secret", "sensitivity"),
        ("retention: r", "retention: q", "retention must be one of"),
        ("years: 5", "years: 0", "retentions.r"),
        ("years: 5", "years: true", "retentions.r"),
        ("{ years: 5, basis: [x] }", "{ basis: [x] }", "retentions.r"),
        ("kinds: [other]", "kinds: [attic]", "kinds"),
        ("kinds: [other]", "kinds: []", "kinds"),
        ("kinds: [other]", "kinds: [other, other]", "repeated"),
        ("state: listed", "state: known", "state must be one of"),
        ("state: listed", "state: listed\n    consent: cookies", "consent must be one of"),
        ("state: listed", "state: listed\n    aliases: [paper]", "repeated: paper"),
        ("state: listed\n", "state: listed\n" + SECOND, "repeated: paper"),
        ("state: listed", "state: listed\n    feeds: { forms: ['App. 3'] }", "feeds.forms"),
    ],
)
def test_a_wrong_registry_is_refused_with_the_entry_named(old, new, message):
    assert old in GOOD
    with pytest.raises(RegistryError, match=re.escape(message)):
        parse(GOOD.replace(old, new, 1), "XT", KINDS)
