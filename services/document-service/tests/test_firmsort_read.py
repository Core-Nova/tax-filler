"""AF12: the text of a firm file, from a text layer and by OCR (synthetic documents)."""

from __future__ import annotations

import contextlib
import random

import cv2
import numpy as np
import pytest

from docscan.firm.model import KINDS
from docscan.firmsort.engine import build_sorter
from docscan.firmsort.read import InProcessReader, SandboxedReader, read_text
from docscan.pipeline.engine import ScanError
from docscan.pipeline.ocr import OcrError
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
    with pytest.raises(ScanError, match="ValueError"):
        read_text(b"hello, this is not a pdf or an image", "x.pdf")


def test_a_file_that_breaks_a_decoder_is_a_scan_error_not_a_crash():
    tiny = cv2.imencode(".png", np.zeros((1, 1, 3), np.uint8))[1].tobytes()
    broken_pdf = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"
    for data in (tiny, broken_pdf):
        with contextlib.suppress(ScanError, OcrError):
            read_text(data, "f")  # a refusal of the file; anything else ends a child


def test_the_sandbox_child_survives_a_file_it_cannot_read():
    reader = SandboxedReader(timeout=60)
    try:
        for _ in range(2):
            with pytest.raises(ScanError):
                reader.read(b"hello, this is not a pdf or an image", "x.pdf")
        assert reader._box is not None
        assert reader._box.started == 1  # the same child answered both reads
    finally:
        reader.close()
