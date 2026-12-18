"""Rules of docscan.pipeline.upload_check: one test per limit, so a changed limit shows up here."""

from __future__ import annotations

import time
import zlib

import pytest

from docscan.pipeline import upload_check as uc
from docscan.pipeline.upload_check import UploadRejected, inspect_upload, render_scale, sniff_kind

from . import fuzz_corpus as fc


def code_of(data: bytes, max_pages: int = 30) -> str:
    with pytest.raises(UploadRejected) as info:
        inspect_upload(data, max_pages)
    return info.value.code


def test_kind_is_decided_by_magic_bytes_only():
    assert sniff_kind(b"%PDF-1.7") == "pdf"
    assert sniff_kind(b"\x89PNG\r\n\x1a\n") == "png"
    assert sniff_kind(b"\xff\xd8\xff\xe0") == "jpeg"
    assert (
        sniff_kind(b"") is None
        and sniff_kind(b"GIF89a") is None
        and sniff_kind(b"PK\x03\x04") is None
    )


def test_unknown_magic_is_an_unsupported_file_type():
    assert code_of(b"PK\x03\x04 zip") == "unsupported_file_type"
    assert code_of(b"") == "unsupported_file_type"


def test_a_valid_pdf_and_image_report_their_page_counts():
    assert inspect_upload(fc.blank_pdf(3), 30) == ("pdf", 3)
    assert inspect_upload(fc.bilevel_png(100, 100), 30) == ("png", 1)


def test_pages_over_the_limit_are_refused_without_rendering():
    assert code_of(fc.blank_pdf(31)) == "too_many_pages"
    assert inspect_upload(fc.blank_pdf(5), 5) == ("pdf", 5)
    assert code_of(fc.blank_pdf(6), max_pages=5) == "too_many_pages"


def test_a_pdf_without_pages_or_unreadable_is_refused():
    assert code_of(fc.blank_pdf(0)) == "unreadable_file"
    assert code_of(b"%PDF-1.7\nnothing else") == "unreadable_file"


def test_a_picture_over_the_pixel_limit_is_refused_from_its_header():
    side = int(uc.MAX_PIXELS**0.5) + 1
    assert code_of(fc.bilevel_png(side, side, rows_written=3)) == "unreadable_file"
    assert inspect_upload(fc.bilevel_png(8000, 8000), 30)[0] == "png"  # 64 MP exactly fits


def test_a_picture_of_zero_size_or_with_a_cut_header_is_refused():
    assert code_of(fc.bilevel_png(0, 0, rows_written=0)) == "unreadable_file"
    assert code_of(b"\x89PNG\r\n\x1a\n\x00\x00") == "unreadable_file"
    assert code_of(b"\xff\xd8\xff") == "unreadable_file"


def test_a_pdf_stream_that_inflates_past_the_cap_is_refused(monkeypatch):
    monkeypatch.setattr(uc, "MAX_STREAM_INFLATED", 1024 * 1024)
    assert code_of(fc.flate_bomb_pdf(2)) == "unreadable_file"


def test_many_streams_that_inflate_past_the_total_cap_are_refused(monkeypatch):
    monkeypatch.setattr(uc, "MAX_TOTAL_INFLATED", 2 * 1024 * 1024)
    monkeypatch.setattr(uc, "MAX_STREAM_INFLATED", 4 * 1024 * 1024)
    assert code_of(fc.flate_bomb_pdf(3)) == "unreadable_file"
    assert inspect_upload(fc.flate_bomb_pdf(1), 30)[0] == "pdf"


def test_an_impossible_page_size_is_refused(monkeypatch):
    monkeypatch.setattr(uc, "MAX_PAGE_POINTS", 500.0)
    assert code_of(fc.blank_pdf(1)) == "unreadable_file"  # 595 x 842 is over the patched cap


def test_render_scale_is_the_dpi_scale_for_normal_pages_and_lower_for_huge_ones():
    assert render_scale(595, 842, 200) == pytest.approx(200 / 72)
    scale = render_scale(14400, 14400, 200)
    assert scale < 200 / 72
    assert 14400 * 14400 * scale * scale <= uc.MAX_RENDER_PIXELS * 1.0001


def flate(size: int) -> bytes:
    return b"stream\n" + zlib.compress(bytes(size), 9) + b"\nendstream\n"


def test_a_file_full_of_stream_markers_is_checked_in_linear_time():
    started = time.monotonic()
    uc._check_inflation(b"%PDF-1.4\n" + b"stream\n" * 1_000_000)
    uc._check_inflation(b"%PDF-1.4\n" + b"stream\nx\x9c" * 1_000_000 + b"endstream")
    assert time.monotonic() - started < 20


def test_a_false_marker_does_not_hide_the_bomb_behind_it():
    with pytest.raises(UploadRejected):
        uc._check_inflation(b"% stream\n" + flate(uc.MAX_STREAM_INFLATED + 1))


def test_what_a_broken_stream_yields_before_its_error_counts(monkeypatch):
    size = 8 * 1024 * 1024
    broken = flate(size).replace(b"\nendstream", b"")[:-4] + b"\xff\xff\xff\xff"
    monkeypatch.setattr(uc, "MAX_TOTAL_INFLATED", size)
    with pytest.raises(UploadRejected):
        uc._check_inflation(broken + b"\n" + broken)


def test_a_thirty_page_greyscale_scan_at_300_dpi_is_accepted():
    uc._check_inflation(b"%PDF-1.4\n" + flate(2480 * 3508) * 30)


def test_the_page_image_of_a_huge_pdf_page_is_drawn_within_the_pixel_cap():
    import io

    from PIL import Image

    from docscan.services.documents import render_page_png

    pdf = fc.blank_pdf(1, media=b"[0 0 14400 14400]")  # passes the upload check, 900 MP at 150 DPI
    inspect_upload(pdf, 30)
    with Image.open(io.BytesIO(render_page_png(pdf, 0))) as img:
        assert img.width * img.height <= uc.MAX_RENDER_PIXELS
