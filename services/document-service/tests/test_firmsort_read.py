"""AF12: the text of a firm file, from a text layer and by OCR (synthetic documents)."""

from __future__ import annotations

import random

import cv2
import pytest

from docscan.firm.model import KINDS
from docscan.firmsort.engine import build_sorter
from docscan.firmsort.read import InProcessReader, read_text
from docscan_bg import samples as bg

from . import firmsort_samples as samples


def test_a_born_digital_pdf_is_read_from_its_text_layer_and_sorted():
    sample = samples.invoice(random.Random(3), "purchase")
    got = read_text(samples.pdf_of(sample.text), "f.pdf")
    assert got.source == "text_layer"
    result = build_sorter(frozenset(KINDS)).sort(got.text, own_identifiers=sample.own)
    assert result.kind == "purchase_invoices"
    assert result.fields["issuer_eik"] == sample.fields["issuer_eik"]


def test_a_scanned_image_is_read_by_tesseract_and_sorted():
    sample = samples.payroll(random.Random(4))
    image = bg.render_image(samples.pdf_of(sample.text))
    ok, png = cv2.imencode(".png", image)
    assert ok
    got = InProcessReader().read(png.tobytes(), "scan.png")
    assert got.source == "ocr"
    result = build_sorter(frozenset(KINDS)).sort(got.text)
    assert result.kind == "payroll"


def test_something_that_is_not_a_document_is_refused():
    with pytest.raises(ValueError, match=r"unsupported file type|could not decode"):
        read_text(b"hello, this is not a pdf or an image", "x.pdf")
