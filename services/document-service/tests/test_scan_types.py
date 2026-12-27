"""A person's upload is recognised only as the types the flag lets through (TX06 to TX08)."""

from __future__ import annotations

import pytest

from docscan.doctypes.registry import load_registry
from docscan.events.scan_types import FIRST_TYPES, types_to_skip
from docscan.firm.model import KINDS
from docscan.flags import CODE_DEFAULTS, MORE_TYPES, FlagStore
from docscan.pipeline.engine import scan_upload
from docscan.pipeline.packs import country_templates
from docscan.pipeline.readtext import withheld
from docscan_bg.samples import make_document

TEMPLATED = {t.doc_type for t in country_templates("BG")}
REGISTRY = load_registry("BG", KINDS)


def flags(*on: str) -> FlagStore:
    store = FlagStore()
    store.enable(on)
    return store


def test_the_flag_is_off_and_leaves_the_first_types():
    assert CODE_DEFAULTS[MORE_TYPES] is False
    assert TEMPLATED - types_to_skip(REGISTRY, flags(), "sub") == FIRST_TYPES


def test_with_the_flag_every_type_counts_but_those_with_special_data():
    skipped = types_to_skip(REGISTRY, flags(MORE_TYPES), "sub")
    assert skipped == {"sick_note", "telk_decision", "penalty_act"}


def test_a_country_without_a_registry_skips_nothing():
    assert types_to_skip(load_registry("ZZ", KINDS), flags(), "sub") == frozenset()


def test_a_rental_contract_is_unknown_until_the_flag_is_on():
    pdf = make_document("rental_contract", "standard", 5, 0).pdf
    off = scan_upload(pdf, skip_types=types_to_skip(REGISTRY, flags(), "sub"))
    on = scan_upload(pdf, skip_types=types_to_skip(REGISTRY, flags(MORE_TYPES), "sub"))
    assert (off.doc_type, on.doc_type) == ("unknown", "rental_contract")
    assert off.text["lines"]  # the person can still tap the values


@pytest.mark.parametrize("doc_type", ["sick_note", "telk_decision"])
def test_a_health_paper_of_a_person_is_unknown_and_keeps_no_text(doc_type):
    pdf = make_document(doc_type, "standard", 5, 0).pdf
    result = scan_upload(pdf, skip_types=types_to_skip(REGISTRY, flags(MORE_TYPES), "sub"))
    assert result.doc_type == "unknown"
    assert not result.fields
    assert result.text == withheld(result.source)
