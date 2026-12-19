import io
import json
import random
from dataclasses import replace
from decimal import Decimal

import cv2
import numpy as np
import pytest
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from docscan.pipeline import engine as pipeline
from docscan.pipeline.engine import ScanError, scan
from docscan_bg import samples
from docscan_bg.samples import make_document, make_unknown, render_image

from .conftest import FIXTURES

PDFS = sorted(p for p in FIXTURES.glob("*.00.pdf") if not p.name.startswith("unknown"))
JPGS = sorted(FIXTURES.glob("*.jpg"))


def expected_for(path):
    stem = path.name.split(".")
    return json.loads((FIXTURES / ".".join([*stem[:3], "json"])).read_text(encoding="utf-8"))


@pytest.mark.parametrize("path", PDFS, ids=lambda p: p.name)
def test_text_layer_pdfs_extract_every_field_exactly(path):
    exp = expected_for(path)
    result = scan(path.read_bytes(), path.name)
    assert result.source == "text_layer"
    assert (result.doc_type, result.layout) == (exp["doc_type"], exp["layout"])
    assert result.status == "ok"
    assert not result.missing_required
    for key, value in exp["fields"].items():
        assert result.fields[key].value == value, key
        assert result.fields[key].confidence >= 0.9 or result.fields[key].type == "checkbox"
    # a check over an empty column or row (a certificate column not used, rows 5 and 6 of a
    # rent slip) is skipped
    assert all(c.status in ("passed", "skipped") for c in result.checks)
    assert any(c.status == "passed" for c in result.checks)


@pytest.mark.parametrize("path", JPGS, ids=lambda p: p.name)
def test_degraded_photos_are_classified_and_never_wrong_with_high_confidence(path):
    exp = expected_for(path)
    result = scan(path.read_bytes(), path.name)
    assert result.source == "ocr"
    assert (result.doc_type, result.layout) == (exp["doc_type"], exp["layout"])
    for key, field in result.fields.items():
        if field.confidence >= 0.9:
            assert field.value == exp["fields"][key], key
    right = sum(
        1 for k, v in exp["fields"].items() if k in result.fields and result.fields[k].value == v
    )
    assert right >= 0.8 * len(exp["fields"])


def test_field_results_carry_the_published_shape():
    path = PDFS[0]
    d = scan(path.read_bytes()).to_dict()
    assert {"doc_type", "layout", "template_version", "status", "fields", "checks"} <= d.keys()
    f = d["fields"][0]
    assert {"key", "value", "raw", "confidence", "page", "bbox", "checks"} <= f.keys()
    assert len(f["bbox"]) == 4
    assert all(0 <= v <= 1 for v in f["bbox"])


def test_unknown_documents():
    for data in (
        (FIXTURES / "unknown.prose.00.pdf").read_bytes(),
        make_unknown("rental", 4, 0).pdf,
    ):
        r = scan(data)
        assert r.doc_type == "unknown"
        assert r.status == "unknown"
        assert not r.fields
    img = render_image(make_unknown("prose", 4, 1).pdf)
    _, png = cv2.imencode(".png", img)
    assert scan(png.tobytes()).doc_type == "unknown"


def test_same_input_gives_identical_output_text_layer():
    data = PDFS[0].read_bytes()
    assert scan(data).to_json() == scan(data).to_json()


def test_same_input_gives_identical_output_image():
    data = JPGS[0].read_bytes()
    assert scan(data).to_json() == scan(data).to_json()


def test_scanned_pdf_without_text_layer_uses_the_image_path():
    doc = make_document("sb_45_5", "standard", 2, 0)
    page = render_image(doc.pdf, dpi=150)
    _, jpg = cv2.imencode(".jpg", page)
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(595.3, 841.9), invariant=1)
    c.drawImage(ImageReader(io.BytesIO(jpg.tobytes())), 0, 0, 595.3, 841.9)
    c.save()
    result = scan(buf.getvalue(), "scan.pdf")
    assert result.source == "ocr"
    assert result.doc_type == "sb_45_5"
    assert result.fields["payer_eik"].value == doc.expected["payer_eik"]


def test_layout_choice_falls_back_to_the_layout_that_extracts_cleanly():
    r = scan(make_document("sb_45_1", "stacked_table", 6, 0).pdf)
    assert (r.doc_type, r.layout, r.status) == ("sb_45_1", "stacked_table", "ok")
    assert r.template_version == 2


def _main_employer_values(seed: int) -> dict:
    values = samples._sb_45_1_values(random.Random(seed))
    base = values["taxable_income"] - values["contributions_withheld"]
    values["main_employer"] = True
    values.update(samples._reconciliation(base, values["advance_tax"], Decimal(0)))
    return values


def test_a_failed_arithmetic_check_means_review_and_lower_confidence():
    values = _main_employer_values(8)
    values["annual_tax_base"] += Decimal("100.00")  # no longer income - contributions
    pdf = samples.render_pdf(samples._draw_sb_45_1_label_value(values))
    r = scan(pdf)
    assert r.doc_type == "sb_45_1"
    assert r.status == "needs_review"
    failed = [c for c in r.checks if c.status == "failed"]
    assert failed
    assert failed[0].name == "base_equals_income_minus_contributions"
    for key in failed[0].fields:
        assert r.fields[key].confidence < 0.9
        assert {"name": failed[0].name, "status": "failed"} in r.fields[key].checks


def test_a_reject_check_rejects_the_document():
    template = next(t for t in pipeline.default_templates() if t.layout == "label_value")
    strict = replace(
        template,
        checks=tuple(replace(c, on_fail="reject") for c in template.checks),
    )
    values = _main_employer_values(8)
    values["annual_tax_base"] += Decimal("100.00")
    r = scan(samples.render_pdf(samples._draw_sb_45_1_label_value(values)), templates=[strict])
    assert r.status == "rejected"


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"hello world",
        b"GIF89a....",
        b"\x89PNG\r\n\x1a\nnot really",
        b"%PDF-1.4 garbage",
    ],
)
def test_unsupported_or_corrupt_input_raises_scan_error(data):
    with pytest.raises(ScanError):
        scan(data)


def test_oversize_input_is_refused(monkeypatch):
    monkeypatch.setattr(pipeline, "MAX_BYTES", 10)
    with pytest.raises(ScanError, match="20 MB"):
        scan(b"%PDF-" + b"0" * 20)


def test_undecodable_image_is_refused():
    with pytest.raises(ScanError, match="decode"):
        scan(b"\xff\xd8\xff" + b"\x00" * 50)


def test_sniff():
    assert pipeline.sniff(b"%PDF-1.7") == "pdf"
    assert pipeline.sniff(b"\x89PNG\r\n\x1a\nxx") == "image"
    assert pipeline.sniff(b"\xff\xd8\xff\xe0") == "image"
    with pytest.raises(ScanError):
        pipeline.sniff(b"PK\x03\x04")


def test_upside_down_photo_is_turned_upright():
    doc = make_document("sb_45_1", "label_value", 1, 0)
    page = render_image(doc.pdf)
    flipped = np.ascontiguousarray(page[::-1, ::-1])
    _, png = cv2.imencode(".png", flipped)
    r = scan(png.tobytes())
    assert r.doc_type == "sb_45_1"
    assert r.fields["employer_eik"].value == doc.expected["employer_eik"]


def test_a_certificate_from_an_employer_that_is_not_the_main_one_skips_the_base_check():
    values = samples._sb_45_1_values(random.Random(8))
    values["main_employer"] = False
    for key in [k for k in values if k.startswith("_") or k == "annual_tax_base"]:
        del values[key]
    values["tax_total"] = values["advance_tax"]
    r = scan(samples.render_pdf(samples._draw_sb_45_1_label_value(values)))
    assert r.doc_type == "sb_45_1"
    assert r.status == "ok"
    assert r.fields["main_employer"].value is False
    assert "annual_tax_base" not in r.fields
    assert r.fields["tax_total"].value == f"{values['advance_tax']:.2f}"
    by_name = {c.name: c.status for c in r.checks}
    assert by_name["base_equals_income_minus_contributions"] == "skipped"
    assert by_name["advance_not_above_ten_percent"] == "passed"


def test_row_20_is_read_as_the_tax_and_column_9_as_the_advance_tax():
    values = _main_employer_values(11)
    r = scan(samples.render_pdf(samples._draw_sb_45_1_stacked_table(values)))
    assert (r.doc_type, r.layout) == ("sb_45_1", "stacked_table")
    assert r.fields["tax_total"].value == f"{values['tax_total']:.2f}"
    assert r.fields["advance_tax"].value == f"{values['advance_tax']:.2f}"
    assert all(c.status == "passed" for c in r.checks)
