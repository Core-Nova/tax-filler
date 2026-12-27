import shutil
from pathlib import Path

import numpy as np
import pytest

from docscan.pipeline import ocr
from docscan.pipeline.templates import OcrHints
from docscan_bg.samples import make_document, render_image

needs_tesseract = pytest.mark.skipif(
    not (shutil.which(ocr.tesseract_cmd()) or Path(ocr.tesseract_cmd()).exists()),
    reason="tesseract not installed",
)

TSV = (
    "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n"
    "1\t1\t0\t0\t0\t0\t0\t0\t1000\t2000\t-1\t\n"
    "5\t1\t1\t1\t1\t1\t100\t200\t300\t50\t96.5\tЕИК\n"
    "5\t1\t1\t1\t1\t2\t500\t200\t200\t50\t-1\tjunk\n"
    "5\t1\t1\t1\t1\t3\t800\t200\t300\t50\t88\t12345\n"
    "5\t1\t1\t1\t1\t4\t100\t300\t50\t50\t90\t \n"
)


def test_parse_tsv_keeps_words_scales_boxes_and_drops_noise():
    words = ocr.parse_tsv(TSV, page=2, width=1000, height=2000)
    assert [w.text for w in words] == ["ЕИК", "12345"]
    first = words[0]
    assert first.page == 2
    assert first.conf == 0.965
    assert (first.x0, first.y0, first.x1, first.y1) == (0.1, 0.1, 0.4, 0.125)
    assert words[1].x1 == 1.0  # clamped to the page


def test_tesseract_cmd_prefers_the_environment(monkeypatch):
    monkeypatch.setenv("TESSERACT_CMD", "/opt/custom/tesseract")
    assert ocr.tesseract_cmd() == "/opt/custom/tesseract"


def test_missing_tesseract_is_a_clear_error(monkeypatch):
    monkeypatch.setenv("TESSERACT_CMD", "/definitely/not/here/tesseract")
    with pytest.raises(ocr.OcrError, match="TESSERACT_CMD"):
        ocr.ocr_page(np.full((50, 50), 255, np.uint8))


def test_tessdata_dir_points_at_the_repo_data():
    d = ocr.tessdata_dir()
    assert (d / "bul.traineddata").exists()
    assert (d / "eng.traineddata").exists()
    assert ocr.missing_languages() == []


def test_missing_language_files_are_named(monkeypatch, tmp_path):
    monkeypatch.setenv("TESSDATA_DIR", str(tmp_path))
    (tmp_path / "eng.traineddata").write_bytes(b"x")
    assert ocr.missing_languages() == ["bul", "osd"]


@pytest.fixture(scope="module")
def clean_page():
    doc = make_document("sb_45_1", "label_value", 1, 0)
    return doc, render_image(doc.pdf, dpi=200)


@needs_tesseract
def test_ocr_page_reads_cyrillic_with_confidences(clean_page):
    doc, img = clean_page
    page = ocr.ocr_page(img, 0)
    assert page.source == "ocr"
    texts = {w.text for w in page.words}
    assert "СЛУЖЕБНА" in texts
    assert doc.expected["employer_eik"] in texts
    assert all(0 <= w.conf <= 1 and 0 <= w.x0 < w.x1 <= 1 for w in page.words)


@needs_tesseract
def test_ocr_region_rereads_with_whitelist_in_page_coordinates(clean_page):
    doc, img = clean_page
    page = ocr.ocr_page(img, 0)
    eik = next(w for w in page.words if w.text == doc.expected["employer_eik"])
    pad = (eik.x0 - 0.005, eik.y0 - 0.004, eik.x1 + 0.005, eik.y1 + 0.004)
    words = ocr.ocr_region(img, pad, OcrHints(7, "0123456789"), page=0)
    assert "".join(w.text for w in words) == doc.expected["employer_eik"]
    assert abs(words[0].x0 - eik.x0) < 0.01
    assert abs(words[0].y0 - eik.y0) < 0.01


@needs_tesseract
def test_ocr_region_of_nothing_is_empty(clean_page):
    _, img = clean_page
    assert ocr.ocr_region(img, (0.5, 0.5, 0.5, 0.5), OcrHints(7), page=0) == []


@needs_tesseract
def test_detect_rotation_on_upright_and_upside_down_pages(clean_page):
    _, img = clean_page
    assert ocr.detect_rotation(img) == 0
    assert ocr.detect_rotation(np.ascontiguousarray(img[::-1, ::-1])) == 180
