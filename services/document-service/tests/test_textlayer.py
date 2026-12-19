from docscan.pipeline import textlayer
from docscan.pipeline.words import PageWords
from docscan_bg.samples import make_document, make_unknown

from .conftest import word


def test_extracts_words_with_normalised_boxes():
    doc = make_document("sb_45_1", "label_value", seed=1, index=0)
    pages = textlayer.extract_pages(doc.pdf)
    assert len(pages) == 1
    assert pages[0].source == "text_layer"
    texts = [w.text for w in pages[0].words]
    assert "СЛУЖЕБНА" in texts
    assert doc.expected["employer_eik"] in texts
    for w in pages[0].words:
        assert 0 <= w.x0 < w.x1 <= 1
        assert 0 <= w.y0 < w.y1 <= 1
        assert w.conf == 1.0
    title = next(w for w in pages[0].words if w.text == "СЛУЖЕБНА")
    assert title.y0 < 0.25  # upper part of the page, below the employer box as on the official form


def test_real_documents_have_a_usable_layer():
    for doc in (make_document("sb_45_5", "standard", 1, 0), make_unknown("prose", 1, 0)):
        assert textlayer.has_usable_text_layer(textlayer.extract_pages(doc.pdf))


def _page(words):
    return [PageWords(0, words)]


def test_too_few_words_is_not_usable():
    assert not textlayer.has_usable_text_layer(_page([word("дума", 0.1, 0.1)] * 5))
    assert not textlayer.has_usable_text_layer([])


def test_broken_font_map_is_not_usable():
    garbage = [word("(cid:12)(cid:40)", 0.1, 0.1)] * 30
    assert not textlayer.has_usable_text_layer(_page(garbage))
    replaced = [word("���", 0.1, 0.1)] * 30
    assert not textlayer.has_usable_text_layer(_page(replaced))


def test_wrong_script_is_not_usable():
    greek = [word("αβγδεζηθ", 0.1, 0.1)] * 30
    assert not textlayer.has_usable_text_layer(_page(greek))
    cyrillic = [word("Тест", 0.1, 0.1)] * 30
    assert textlayer.has_usable_text_layer(_page(cyrillic))
