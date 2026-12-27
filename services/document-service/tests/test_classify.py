from dataclasses import replace

import pytest

from docscan.pipeline import textlayer
from docscan.pipeline.classify import UNKNOWN, classify, score_template
from docscan.pipeline.packs import repo_packs_root
from docscan.pipeline.templates import load_templates
from docscan_bg.samples import LAYOUTS, make_document, make_unknown

BG_2026 = repo_packs_root() / "BG" / "2026" / "templates"
TEMPLATES = load_templates(BG_2026)


def pages_of(doc):
    return textlayer.extract_pages(doc.pdf)


@pytest.mark.parametrize(("doc_type", "layout"), LAYOUTS)
def test_each_layout_is_identified_with_its_own_layout(doc_type, layout):
    for i in range(3):
        c = classify(TEMPLATES, pages_of(make_document(doc_type, layout, 3, i)))
        assert (c.doc_type, c.layout) == (doc_type, layout)
        assert c.score >= 0.95
        assert c.margin >= 0.15


def _template(doc_type, layout="standard"):
    return next(t for t in TEMPLATES if t.doc_type == doc_type and t.layout == layout)


def test_sibling_forms_are_told_apart_by_the_article_paragraph():
    one = score_template(
        _template("sb_45_1", "label_value"),
        pages_of(make_document("sb_45_5", "standard", 1, 0)),
    )
    # the shared payer box and wording reach the anchors; the title and the ал. 5 negative
    # keep it far below the threshold
    assert one.negative > 0
    assert one.score < 0.5


@pytest.mark.parametrize("i", range(3))
def test_the_payment_slip_and_the_two_certificates_are_told_apart(i):
    """СИС (чл. 45, ал. 4), the ал. 5 certificate and the ал. 1 employer certificate share the payer
    box and words."""
    docs = {
        "smetka_izplateni_sumi": make_document("smetka_izplateni_sumi", "standard", 11, i),
        "sb_45_5": make_document("sb_45_5", "standard", 11, i),
        "sb_45_1": make_document("sb_45_1", "label_value", 11, i),
    }
    for want, doc in docs.items():
        c = classify(TEMPLATES, pages_of(doc))
        assert c.doc_type == want, (want, c.scores[:3])
        assert c.margin >= 0.5, (want, c.scores[:3])
    slip_on_cert = score_template(_template("sb_45_5"), pages_of(docs["smetka_izplateni_sumi"]))
    cert_on_slip = score_template(_template("smetka_izplateni_sumi"), pages_of(docs["sb_45_5"]))
    assert slip_on_cert.negative > 0
    assert slip_on_cert.score < 0.5
    assert cert_on_slip.negative > 0
    assert cert_on_slip.score < 0.5


@pytest.mark.parametrize("kind", ["prose", "proxy"])
def test_unrelated_documents_are_unknown(kind):
    c = classify(TEMPLATES, pages_of(make_unknown(kind, 1, 0)))
    assert c.doc_type == UNKNOWN
    assert c.layout is None
    assert c.score < 0.5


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
    from docscan.pipeline import classify as mod

    doc = pages_of(make_document("sb_45_1", "label_value", 1, 0))
    fake = mod.TemplateScore
    scores = [fake("a", "x", 0.9, 1, 1, None, 0), fake("b", "y", 0.85, 1, 1, None, 0)]
    monkeypatch.setattr(mod, "_score", lambda t, text, title=None: scores.pop(0))
    tpls = load_templates(BG_2026)[:2]
    tpls = [
        type(tpls[0])(**{**tpls[0].__dict__, "doc_type": "a", "layout": "x"}),
        type(tpls[0])(**{**tpls[0].__dict__, "doc_type": "b", "layout": "y"}),
    ]
    c = mod.classify(tpls, doc)
    assert c.doc_type == UNKNOWN
    assert c.margin < 0.15


FIRM_TYPES = ("invoice", "bank_statement", "payroll")


@pytest.mark.parametrize("i", range(2))
def test_the_firm_documents_are_told_apart(i):
    """Invoices, bank statements and payroll summaries (AX11) share amounts and EIK lines; each
    scores far below the threshold on the others' templates."""
    for want in FIRM_TYPES:
        pages = pages_of(make_document(want, "standard", 13, i))
        c = classify(TEMPLATES, pages)
        assert c.doc_type == want, (want, c.scores[:3])
        assert c.margin >= 0.5, (want, c.scores[:3])
        for other in FIRM_TYPES:
            if other != want:
                assert score_template(_template(other), pages).score < 0.5, (want, other)


def test_templates_without_a_title_on_the_page_do_not_change_the_answer():
    """Their anchors are only looked for when the answer could depend on them."""
    pages = pages_of(make_document("invoice", "standard", 3, 0))
    c = classify(TEMPLATES, pages)
    everything = [score_template(t, pages) for t in TEMPLATES]
    assert c.doc_type == max(everything, key=lambda s: s.score).doc_type
    assert c.score == max(s.score for s in everything)
    unknown = classify(TEMPLATES, pages_of(make_unknown("prose", 1, 0)))
    assert len(unknown.scores) == len(TEMPLATES)


def test_three_negative_phrases_take_the_whole_penalty():
    pages = pages_of(make_document("invoice", "standard", 3, 0))
    base = _template("invoice")
    many = replace(
        base.classify,
        negative_phrases=("Сума на ДДС", "Сума за плащане", "Данъчна основа", "а", "б", "в", "г"),
    )
    assert score_template(replace(base, classify=many), pages).negative == 1.0
    one = replace(base.classify, negative_phrases=("Сума на ДДС", *"абвгд"))
    assert score_template(replace(base, classify=one), pages).negative == pytest.approx(1 / 3, 0.01)
