import pytest

from docscan.pipeline.engine import scan
from docscan.pipeline.readtext import read_text
from docscan.pipeline.words import PageWords

from .conftest import word

# test-quality: synthetic the IBAN registry's published example, a test vector
TEST_IBAN = "BG80BNBG96611020345678"


def _row(*cells, y=0.1, page=0):
    """Words of one line with normal spaces; a tuple (text, x) starts a column at x."""
    out, x = [], 0.05
    for cell in cells:
        text, x = cell if isinstance(cell, tuple) else (cell, x)
        w = word(text, x, y, page=page)
        out.append(w)
        x = w.x1 + 0.6 * (w.x1 - w.x0) / len(text)
    return out


def _found(*rows):
    words = [w for i, row in enumerate(rows) for w in _row(*row, y=0.1 + 0.05 * i)]
    return read_text([PageWords(0, words)], "ocr")["found"]


def _pairs(*rows):
    return [(f["kind"], f["value"]) for f in _found(*rows)]


def test_an_amount_with_its_label():
    (found,) = _found(["Обща", "сума:", "1", "234,56", "лв."])
    assert (found["kind"], found["value"], found["label"]) == ("amount", "1234.56", "Обща сума")
    assert found["page"] == 0
    assert len(found["bbox"]) == 4


def test_a_row_number_in_its_own_column_is_not_part_of_the_amount():
    assert _pairs(["5", ("600,00", 0.6)]) == [("amount", "600.00")]


def test_two_amounts_in_columns_stay_apart():
    assert _pairs([("100,00", 0.3), ("250,00", 0.7)]) == [
        ("amount", "100.00"),
        ("amount", "250.00"),
    ]


def test_a_value_alone_takes_the_words_above_it_as_label():
    found = _found(["Доход", ("Данък", 0.6)], [("900,00", 0.05), ("90,00", 0.6)])
    assert [(f["value"], f["label"]) for f in found] == [("900.00", "Доход"), ("90.00", "Данък")]


@pytest.mark.parametrize("text", ["2025", "12.2025", "1.2.3", "31.02.2025"])
def test_plain_numbers_and_impossible_dates_are_not_values(text):
    assert _pairs(["№", text]) == []


def test_dates_ibans_and_identifiers():
    assert _pairs(["Дата", "05.03.2025"]) == [("date", "2025-03-05")]
    assert _pairs(["IBAN", TEST_IBAN]) == [("iban", TEST_IBAN)]
    grouped = [TEST_IBAN[i : i + 4] for i in range(0, 22, 4)]
    assert _pairs(["IBAN", *grouped]) == [("iban", TEST_IBAN)]
    assert _pairs(["IBAN", TEST_IBAN[:-1] + "9"]) == []


def test_empty_pages_give_empty_text():
    assert read_text([PageWords(0, [])], "ocr") == {
        "version": 1,
        "source": "ocr",
        "lines": [],
        "found": [],
    }


def test_a_photo_of_an_unknown_document_gives_its_text():
    from docscan_bg.samples import make_unknown, make_variant, render_image

    image = render_image(make_unknown("prose", 5, 0).pdf)
    data, _ = make_variant(image, "rot_m5_photo", "t")
    result = scan(data)
    assert result.doc_type == "unknown"
    assert result.text["source"] == "ocr"
    assert len(result.text["lines"]) > 3
    assert "text" not in result.to_dict()


def test_a_photo_of_a_known_form_finds_the_amounts_the_template_reads():
    from pathlib import Path

    photo = Path(__file__).parent / "fixtures" / "sb_45_1.label_value.00.perspective.jpg"
    result = scan(photo.read_bytes(), tax_year=2025)
    amounts = {f.value for f in result.fields.values() if f.value and "." in str(f.value)}
    found = {f["value"] for f in result.text["found"] if f["kind"] == "amount"}
    assert amounts
    assert amounts <= found
