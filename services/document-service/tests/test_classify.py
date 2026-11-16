import pytest

from docscan import textlayer
from docscan.classify import UNKNOWN, classify, score_template
from docscan.samples import LAYOUTS, make_document, make_unknown
from docscan.templates import load_templates

TEMPLATES = load_templates()


def pages_of(doc):
    return textlayer.extract_pages(doc.pdf)


@pytest.mark.parametrize(("doc_type", "layout"), LAYOUTS)
def test_each_layout_is_identified_with_its_own_layout(doc_type, layout):
    for i in range(3):
        c = classify(TEMPLATES, pages_of(make_document(doc_type, layout, 3, i)))
        assert (c.doc_type, c.layout) == (doc_type, layout)
        assert c.score >= 0.95 and c.margin >= 0.15


def test_sibling_forms_are_told_apart_by_the_article_paragraph():
    one = score_template(
        next(t for t in TEMPLATES if t.layout == "label_value"),
        pages_of(make_document("sb_45_4", "standard", 1, 0)),
    )
    assert one.negative == 1.0 and one.score < 0.3


@pytest.mark.parametrize("kind", ["prose", "rental"])
def test_unrelated_documents_are_unknown(kind):
    c = classify(TEMPLATES, pages_of(make_unknown(kind, 1, 0)))
    assert c.doc_type == UNKNOWN and c.layout is None and c.score < 0.5


def test_no_templates_or_no_words_is_unknown():
    assert classify([], []).doc_type == UNKNOWN
    assert classify(TEMPLATES, []).doc_type == UNKNOWN


def test_below_threshold_is_unknown_even_if_best():
    doc = pages_of(make_document("smetka_izplateni_sumi", "standard", 1, 0))
    raised = [t for t in TEMPLATES if t.doc_type == "smetka_izplateni_sumi"]
    assert classify(raised, doc).doc_type == "smetka_izplateni_sumi"
    # drop the page body: the title alone cannot reach the threshold
    only_title = [type(doc[0])(0, [w for w in doc[0].words if w.y0 < 0.1])]
    assert classify(raised, only_title).doc_type == UNKNOWN


def test_ambiguity_between_types_is_unknown(monkeypatch):
    """Two different types scoring alike (margin below delta) must not be accepted."""
    from docscan import classify as mod

    doc = pages_of(make_document("sb_45_1", "label_value", 1, 0))
    fake = mod.TemplateScore
    scores = [fake("a", "x", 0.9, 1, 1, None, 0), fake("b", "y", 0.85, 1, 1, None, 0)]
    monkeypatch.setattr(mod, "score_template", lambda t, p: scores.pop(0))
    tpls = load_templates()[:2]
    tpls = [
        type(tpls[0])(**{**tpls[0].__dict__, "doc_type": "a", "layout": "x"}),
        type(tpls[0])(**{**tpls[0].__dict__, "doc_type": "b", "layout": "y"}),
    ]
    c = mod.classify(tpls, doc)
    assert c.doc_type == UNKNOWN and c.margin < 0.15
