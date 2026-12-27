"""The diagnosis on a sick note, on the decision of a medical board or on any other medical paper is
never read into a field, into the recognised text or into anything the scanner returns (TX07)."""

from __future__ import annotations

import json

import pytest

from docscan.pipeline.engine import scan
from docscan.pipeline.packs import country_templates
from docscan.pipeline.readtext import carries_health_data, withheld
from docscan.pipeline.templates import TEXT_FIELDS_ONLY
from docscan.pipeline.words import PageWords
from docscan_bg.samples import make_document, make_unknown, make_variant, render_image
from docscan_bg.samples.employment import DUMMY_DIAGNOSIS, DUMMY_ICD

from .conftest import word

HEALTH = ("sick_note", "telk_decision")
# single words too: a part of the diagnosis is as bad as all of it
MEDICAL = [*DUMMY_DIAGNOSIS.casefold().split(), DUMMY_ICD.casefold(), "диагноза", "мкб"]


def assert_nothing_medical(result) -> None:
    whole = json.dumps(result.to_dict(), ensure_ascii=False).casefold()
    text = json.dumps(result.text, ensure_ascii=False).casefold()
    assert [w for w in MEDICAL if w in whole or w in text] == []


@pytest.mark.parametrize("doc_type", HEALTH)
@pytest.mark.parametrize("index", range(3))
def test_the_pdf_gives_its_fields_and_no_diagnosis(doc_type, index):
    doc = make_document(doc_type, "standard", 31, index)
    result = scan(doc.pdf)
    assert result.doc_type == doc_type
    assert result.fields["person_id"].value == doc.expected["person_id"]
    assert result.text["lines"]  # the words of the fields are kept, so the review can show them
    assert_nothing_medical(result)


@pytest.mark.parametrize("doc_type", HEALTH)
@pytest.mark.parametrize("variant", ["clean", "rot_m5_photo"])
def test_a_photo_gives_no_diagnosis(doc_type, variant):
    page = render_image(make_document(doc_type, "standard", 31, 0).pdf)
    image, _ = make_variant(page, variant, "health")
    result = scan(image)
    assert result.doc_type == doc_type
    assert_nothing_medical(result)


def test_a_medical_paper_without_a_template_keeps_no_text_at_all():
    result = scan(make_unknown("epicrisis", 31, 0).pdf)
    assert result.doc_type == "unknown"
    assert result.text == withheld(result.source)
    assert_nothing_medical(result)


def test_other_unknown_papers_keep_their_text():
    assert scan(make_unknown("proxy", 31, 0).pdf).text["lines"]


def test_no_field_of_a_health_template_names_the_illness():
    templates = [t for t in country_templates("BG") if t.doc_type in HEALTH]
    assert {t.doc_type for t in templates} == set(HEALTH)
    for t in templates:
        assert t.recognised_text == TEXT_FIELDS_ONLY
        for f in t.fields.values():
            said = " ".join((f.key, *f.anchors)).casefold()
            assert not any(w in said for w in ("диагноз", "мкб", "diagnos", "icd", "лечение"))


@pytest.mark.parametrize(("text", "medical"), [("Диагноза:", True), ("Дата:", False)])
def test_the_caption_of_a_diagnosis_marks_a_page(text, medical):
    assert carries_health_data([PageWords(0, [word(text, 0.1, 0.1)])]) is medical
