"""pdfium is not thread-safe: one place opens PDFs, and one thread at a time is inside it."""

from __future__ import annotations

import re
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from docscan.pipeline.pdfdoc import open_pdf
from docscan.pipeline.upload_check import inspect_upload

from . import fuzz_corpus as fc

SRC = Path(__file__).parents[1] / "src"


def _count_pages(started: threading.Event, entered: threading.Event) -> int:
    started.set()
    with open_pdf(fc.blank_pdf(2)) as pdf:
        entered.set()
        return len(pdf)


def test_a_second_thread_waits_until_the_first_has_closed_its_pdf():
    started, entered = threading.Event(), threading.Event()
    with ThreadPoolExecutor(1) as pool:
        with open_pdf(fc.blank_pdf(1)):
            second = pool.submit(_count_pages, started, entered)
            assert started.wait(10)
            assert not entered.wait(0.3)
        assert second.result(10) == 2


def test_a_pdf_that_cannot_be_opened_or_used_frees_the_lock_for_other_threads():
    with pytest.raises(Exception, match="Failed to load document"), open_pdf(b"not a pdf"):
        pass
    with pytest.raises(ValueError, match="inside"), open_pdf(fc.blank_pdf(1)):
        raise ValueError("inside")
    with ThreadPoolExecutor(1) as pool:
        assert pool.submit(inspect_upload, fc.blank_pdf(3), 30).result(10) == ("pdf", 3)


def test_uploads_checked_at_the_same_time_all_get_their_own_answer():
    files = [fc.blank_pdf(n) for n in range(1, 9)] * 25
    with ThreadPoolExecutor(8) as pool:
        answers = list(pool.map(lambda data: inspect_upload(data, 30), files))
    assert answers == [("pdf", n) for n in range(1, 9)] * 25


def test_only_pdfdoc_opens_a_pdf_with_pdfium():
    opens = re.compile(r"pdfium\.PdfDocument\(|FPDF_Load\w*Document\(")
    found = [p.name for p in SRC.rglob("*.py") if opens.search(p.read_text(encoding="utf-8"))]
    assert found == ["pdfdoc.py"]
