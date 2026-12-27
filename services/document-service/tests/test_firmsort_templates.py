"""Every document type with a template lands in its own folder kind (TX06 to TX08): the sorter reads
the text of the synthetic sample of each layout and names the same type as the template does."""

from __future__ import annotations

import pytest

from docscan.doctypes.registry import load_registry
from docscan.firm.model import KINDS
from docscan.firmsort.engine import ACCEPTED, DIRECTION_UNKNOWN, build_sorter
from docscan.firmsort.read import read_text
from docscan_bg.samples import LAYOUTS, make_document, make_unknown
from docscan_bg.samples.employment import DUMMY_DIAGNOSIS, DUMMY_ICD

# a person's yearly papers have no folder kind of their own: a firm places them by hand
PERSONAL = {"sb_45_1", "sb_45_5", "smetka_izplateni_sumi", "nra_income_statement"}
SORTED_LAYOUTS = [pair for pair in LAYOUTS if pair[0] not in PERSONAL]


@pytest.fixture(scope="module")
def sorter():
    return build_sorter(frozenset(KINDS))


@pytest.fixture(scope="module")
def registry():
    return load_registry("BG", KINDS)


@pytest.mark.parametrize(("doc_type", "layout"), SORTED_LAYOUTS)
def test_a_sample_of_each_layout_lands_in_its_kind(sorter, registry, doc_type, layout):
    for index in range(3):
        doc = make_document(doc_type, layout, 5, index)
        result = sorter.sort(read_text(doc.pdf).text)
        found = registry.get(result.doc_type)
        assert found is registry.get(doc_type), result.candidates
        # an invoice waits for the client's own identifier to know its direction
        assert result.reason in {ACCEPTED, DIRECTION_UNKNOWN}
        assert result.kind in found.kinds if result.kind else len(found.kinds) == 2


@pytest.mark.parametrize("kind", ["prose", "proxy", "epicrisis"])
def test_other_papers_are_left_for_a_person(sorter, kind):
    assert not sorter.sort(read_text(make_unknown(kind, 5, 0).pdf).text).accepted


@pytest.mark.parametrize("doc_type", ["sick_note", "telk_decision"])
def test_sorting_a_health_paper_keeps_no_medical_word(sorter, doc_type):
    text = read_text(make_document(doc_type, "standard", 5, 0).pdf).text
    assert DUMMY_ICD in text  # the page does carry it
    stored = repr(sorter.sort(text)).casefold()
    assert DUMMY_ICD.casefold() not in stored
    assert DUMMY_DIAGNOSIS.split()[0].casefold() not in stored
