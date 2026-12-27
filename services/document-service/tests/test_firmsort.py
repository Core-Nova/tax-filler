"""AF12: template rules sort a firm's documents: kind, fields, confidence, checksums, near-misses
and the
accuracy over generated samples (synthetic texts only, no LLM, no cloud OCR)."""

from __future__ import annotations

import random
from pathlib import Path

import pytest
import yaml

from docscan.firm.model import KINDS
from docscan.firmsort import engine
from docscan.firmsort.engine import (
    ACCEPTED,
    AMBIGUOUS,
    BELOW_THRESHOLD,
    DIRECTION_UNKNOWN,
    NO_TEXT,
    FirmKeyword,
    build_sorter,
)
from docscan.firmsort.rules import RulesError, parse_rules, rules_path
from docscan.pipeline.adapters import current_adapter

from . import firmsort_samples as samples

KIND_SET = frozenset(KINDS)
GOLDEN_SEEDS = (11, 12, 13, 14)
PER_SEED = 6


@pytest.fixture(scope="module")
def sorter():
    return build_sorter(KIND_SET)


def test_the_rule_file_loads_and_every_kind_is_a_firm_kind(sorter):
    rules = sorter.rules
    assert rules.label == "BG-2"
    assert {r.doc_type for r in rules.doc_types} >= {
        "invoice", "credit_note", "debit_note", "bank_statement", "payroll_sheet",
        "contract", "nra_letter", "employment_contract", "cmr", "sick_note",
    }  # fmt: skip
    assert all(set(r.kinds) <= KIND_SET for r in rules.doc_types)
    assert rules_path("BG").name == "v2.yaml"


def test_a_rule_file_that_breaks_the_schema_is_refused():
    adapter = current_adapter()
    good = rules_path("BG").read_text(encoding="utf-8")
    data = yaml.safe_load(good)
    data["doc_types"]["invoice"]["kinds"] = ["no_such_kind"]
    with pytest.raises(RulesError):
        parse_rules(yaml.safe_dump(data, allow_unicode=True), adapter.fold_text, KIND_SET)
    data = yaml.safe_load(good)
    data["doc_types"]["invoice"]["fields"][0]["name"] = "home_address"
    with pytest.raises(RulesError, match="not one filing needs"):
        parse_rules(yaml.safe_dump(data, allow_unicode=True), adapter.fold_text, KIND_SET)
    with pytest.raises(RulesError):
        parse_rules("country: BG", adapter.fold_text, KIND_SET)


@pytest.mark.parametrize("make", samples.POSITIVE, ids=lambda m: m(random.Random(0)).name)
@pytest.mark.parametrize("noise", [0.0, 0.2], ids=["clean", "mixed-script"])
def test_each_kind_is_recognised_with_its_fields(sorter, make, noise):
    rng = random.Random(5)
    sample = make(rng)
    text = samples.noisy(sample.text, rng, noise) if noise else sample.text
    result = sorter.sort(text, own_identifiers=sample.own)
    assert result.reason == ACCEPTED, result
    assert (result.kind, result.doc_type) == (sample.kind, sample.doc_type)
    assert result.confidence >= sorter.rules.threshold
    if not noise:  # a mixed-script text may spoil a value; the checksums then drop it, never guess
        assert {k: result.fields.get(k) for k in sample.fields} == sample.fields


def test_the_bank_layout_is_named_from_its_cue(sorter):
    layouts = {samples.bank_statement(random.Random(2), i).name for i in range(5)}
    got = {
        "bank-" + (sorter.sort(samples.bank_statement(random.Random(2), i).text).layout or "?")
        for i in range(5)
    }
    assert got == layouts


@pytest.mark.parametrize("make", samples.NEGATIVE, ids=lambda m: m(random.Random(0)).name)
def test_what_is_not_a_known_document_is_left_for_a_person(sorter, make):
    sample = make(random.Random(3))
    result = sorter.sort(sample.text)
    assert result.kind is None
    assert not result.accepted
    assert result.reason in {BELOW_THRESHOLD, AMBIGUOUS, NO_TEXT, DIRECTION_UNKNOWN}


def test_a_credit_note_is_not_an_invoice_and_a_proforma_is_neither(sorter):
    rng = random.Random(8)
    assert sorter.sort(samples.credit_note(rng).text).doc_type == "credit_note"
    assert sorter.sort(samples.debit_note(rng).text).doc_type == "debit_note"
    assert sorter.sort(samples.invoice(rng).text, own_identifiers=("x",)).doc_type == "invoice"
    assert not sorter.sort(samples._proforma(rng).text).accepted


def test_an_invoice_names_no_direction_until_the_clients_identifier_is_known(sorter):
    sample = samples.invoice(random.Random(4), "sales")
    result = sorter.sort(sample.text)
    assert (result.reason, result.doc_type, result.kind) == (DIRECTION_UNKNOWN, "invoice", None)
    assert sorter.sort(sample.text, own_identifiers=("123456789",)).kind is None
    assert sorter.sort(sample.text, own_identifiers=sample.own).kind == "sales_invoices"
    buyer = sample.fields["recipient_eik"]
    assert sorter.sort(sample.text, own_identifiers=(buyer,)).kind == "purchase_invoices"


def test_a_number_that_fails_its_checksum_is_not_kept(sorter):
    sample = samples.bad_checksum_invoice(random.Random(6))
    result = sorter.sort(sample.text, own_identifiers=("-",))
    assert result.doc_type == "invoice"
    assert "issuer_eik" not in result.fields
    assert "recipient_eik" in result.fields
    assert "recipient_eik" in result.verified


def test_a_bank_statement_with_a_bad_iban_keeps_no_iban(sorter):
    sample = samples.bank_statement(random.Random(9))
    iban = sample.fields["iban"]
    broken = iban[:-1] + str((int(iban[-1]) + 1) % 10)
    result = sorter.sort(sample.text.replace(iban, broken))
    assert result.kind == "bank_statements"
    assert "iban" not in result.fields


def test_a_firms_own_keyword_adds_to_a_kind_and_can_give_a_kind_no_rule_has(sorter):
    text = (
        "Заповед за командировка на служител до гр. Варна, подписана от управителя на дружеството "
        "на дата според документа, с пътни и дневни разходи по утвърдената вътрешна наредба."
    )
    assert not sorter.sort(text).accepted
    taught = [FirmKeyword("other", "заповед за командировка")]
    result = sorter.sort(text, firm_keywords=taught)
    assert (result.kind, result.doc_type, result.reason) == ("other", "firm_rule", ACCEPTED)
    letter = samples.invoice(random.Random(4), "sales")
    sales = sorter.sort(letter.text, firm_keywords=[FirmKeyword("sales_invoices", "оригинал")])
    assert sales.kind == "sales_invoices"  # the firm's keyword also settles the direction


def test_sorting_is_deterministic(sorter):
    sample = samples.payroll(random.Random(1))
    assert sorter.sort(sample.text) == sorter.sort(sample.text)


def test_only_what_filing_needs_is_kept(sorter):
    for make in samples.POSITIVE:
        result = sorter.sort(make(random.Random(1)).text)
        assert set(result.fields) <= {
            "number", "date", "issuer_eik", "recipient_eik", "amount", "period", "period_from",
            "period_to", "iban", "opening_balance", "closing_balance", "bank",
        }  # fmt: skip


def test_the_result_json_has_no_text_of_the_document(sorter):
    sample = samples.contract(random.Random(1))
    stored = str(engine.to_json(sorter.sort(sample.text)))
    assert "долуподписаните" not in stored
    assert "Пловдив" not in stored


def test_golden_accuracy_over_generated_samples(sorter, capsys):
    """Every positive kind is found (recall) and nothing wrong is given (precision)."""
    positive, negative = [], []
    for seed in GOLDEN_SEEDS:
        rng = random.Random(seed)
        for s in samples.positives(seed, PER_SEED):
            text = samples.noisy(s.text, rng, 0.15) if rng.random() < 0.5 else s.text
            positive.append((s, sorter.sort(text, own_identifiers=s.own)))
        negative += [(s, sorter.sort(s.text)) for s in samples.negatives(seed, PER_SEED)]
    right = sum(1 for s, r in positive if r.kind == s.kind)
    wrong = sum(1 for s, r in positive if r.kind not in (None, s.kind))
    false_accepts = sum(1 for _, r in negative if r.accepted)
    recall = right / len(positive)
    with capsys.disabled():
        print(
            f"\nAF12 golden: {len(positive)} positives, {len(negative)} negatives; "
            f"recall {recall:.3f}, wrong kind {wrong}, false accepts {false_accepts}"
        )
    assert wrong == 0
    assert false_accepts == 0
    assert recall >= 0.95


def test_the_golden_set_only_has_synthetic_identifiers():
    from docscan_bg.identifiers import is_valid_eik

    sample = samples.invoice(random.Random(1))
    assert is_valid_eik(sample.fields["issuer_eik"])
    assert "TEST" in samples.bank_statement(random.Random(1)).fields["iban"]
    assert Path(samples.__file__).read_text(encoding="utf-8").count("BG8") == 0
