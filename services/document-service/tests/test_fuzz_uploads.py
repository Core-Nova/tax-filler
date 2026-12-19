"""K24: upload fuzzing. Truncated, corrupted, wrong-magic, polyglot and bomb files, odd PDF
structures, huge page counts. Every input must end in a defined outcome in bounded time: the scan
returns a result with a final status, or raises ScanError (the worker then fails the document as
``unreadable``). Any other exception would make the worker retry and burn its deliveries, a hang
would pin a worker: both fail here. Fixed seed (fuzz_corpus.SEED); the whole module runs in well
under a minute."""

from __future__ import annotations

import concurrent.futures as cf
import time

import cv2
import numpy as np
import pytest

from docscan.events.worker import STATUS_FROM_SCAN
from docscan.pipeline.engine import MAX_PAGES, ScanError, scan
from docscan.pipeline.upload_check import UploadRejected, inspect_upload

from . import fuzz_corpus as fc

DEADLINE_S = 30  # the slowest honest case takes about 2 s
PROBLEM_CODES = {  # the contract's (P08 added the last two)
    "unsupported_file_type",
    "unreadable_file",
    "too_many_pages",
    "polyglot_file",
    "active_content",
}


def _sample_inputs() -> tuple[bytes, bytes, bytes]:
    pdf = fc.fixture_bytes("sb_45_1.label_value.00.pdf")
    jpeg = fc.fixture_bytes("sb_45_1.label_value.00.perspective.jpg")
    ok, png = cv2.imencode(".png", cv2.imdecode(np.frombuffer(jpeg, np.uint8), cv2.IMREAD_COLOR))
    assert ok
    return pdf, png.tobytes(), jpeg


CASES = fc.corpus(*_sample_inputs())
REJECTED_BY_HEADER = {
    # what the upload check must refuse before any decoder or renderer runs
    "png-bomb-16k-square",
    "png-bomb-header-only-60k",
    "png-zero-size",
    "jpeg-claims-65535",
    "jpeg-claims-zero",
    "pdf-flate-bomb-64mib",
    "pdf-pages-31",
    "pdf-pages-500",
    "pdf-pages-5000",
    "pdf-zero-pages",
    "zip-bomb",
    "zip-bomb-with-pdf-magic",
    "empty",
    "text-file",
    "exe",
    "html",
    "pdf-magic-png-body",
    "png-magic-pdf-body",
    "jpeg-magic-pdf-body",
}


@pytest.fixture(scope="module")
def pool():
    ex = cf.ThreadPoolExecutor(max_workers=1)
    yield ex
    ex.shutdown(wait=False, cancel_futures=True)


def test_the_corpus_is_stable_and_big_enough():
    again = fc.corpus(*_sample_inputs())
    assert [n for n, _ in again] == [n for n, _ in CASES]
    assert all(a == b for (_, a), (_, b) in zip(again, CASES, strict=True))
    assert len(CASES) >= 80
    assert len({n for n, _ in CASES}) == len(CASES)
    assert {n for n, _ in CASES} >= REJECTED_BY_HEADER


@pytest.mark.parametrize(("name", "data"), CASES, ids=[n for n, _ in CASES])
def test_hostile_upload_ends_in_a_defined_status_in_bounded_time(pool, name, data):
    started = time.monotonic()
    future = pool.submit(scan, data, "")
    try:
        result = future.result(timeout=DEADLINE_S)
    except ScanError:
        result = None  # the worker fails the document: reason "unreadable"
    except cf.TimeoutError:
        pytest.fail(f"{name}: no result within {DEADLINE_S} s (a worker would hang)")
    assert time.monotonic() - started < DEADLINE_S
    if result is not None:
        assert result.status in STATUS_FROM_SCAN  # a status the worker maps to a final state
        assert result.page_count <= MAX_PAGES
    if name in REJECTED_BY_HEADER:
        assert result is None, f"{name} must be refused"


@pytest.mark.parametrize(("name", "data"), CASES, ids=[n for n, _ in CASES])
def test_the_upload_check_agrees_with_the_scan(name, data):
    """What ``complete`` refuses carries a contract code; what it accepts is not on the list."""
    try:
        kind, pages = inspect_upload(data, MAX_PAGES)
    except UploadRejected as exc:
        rejection = exc
    else:
        rejection = None
    if rejection is not None:
        assert rejection.code in PROBLEM_CODES
        assert rejection.message
        return
    assert kind in {"pdf", "png", "jpeg"}
    assert 1 <= pages <= MAX_PAGES
    assert name not in REJECTED_BY_HEADER, f"{name} slipped through the upload check"
