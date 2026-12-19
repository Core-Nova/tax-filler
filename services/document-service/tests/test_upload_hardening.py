"""P08: polyglots, active PDF content, file names, oversized objects and the order of the checks.
Every sample is generated here; nothing hostile is stored as a fixture file."""

from __future__ import annotations

import io
import os
import warnings
import zipfile
import zlib
from dataclasses import replace

import pytest
from PIL import Image

from docscan.clients.malware import MalwareGate, MalwareScanUnavailable, Verdict
from docscan.config import Settings
from docscan.flags import MALWARE_SCAN, FlagRule, FlagStore
from docscan.pipeline import upload_check
from docscan.pipeline.upload_check import UploadRejected, inspect_upload, limit_decoders
from docscan.services.uploads import StoredUpload, UploadInspector, name_refused

from . import fuzz_corpus as fc
from .test_malware import CountingScanner, eicar

PDF = fc.blank_pdf(1)
JPEG = fc.fixture_bytes("sb_45_1.label_value.00.perspective.jpg")
PNG = fc.bilevel_png(100, 100)
GIB = 1024 * 1024 * 1024


def code_of(data: bytes) -> str | None:
    try:
        inspect_upload(data, 30)
    except UploadRejected as exc:
        return exc.code
    return None


def zip_bytes(names: tuple[str, ...] = ("payload.txt",)) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name in names:
            zf.writestr(name, "synthetic content " * 20)
    return buf.getvalue()


def pdf_with(*extra: bytes, catalog: bytes = b"") -> bytes:
    """One blank page; ``extra`` objects are numbers 5, 6, ...; ``catalog`` goes into the
    catalog dictionary."""
    content = b"0 0 10 10 re f"
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R %s >>" % catalog,
        b"<< /Type /Pages /Kids [4 0 R] /Count 1 /MediaBox [0 0 595 842] >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(content), content),
        b"<< /Type /Page /Parent 2 0 R /Contents 3 0 R >>",
        *extra,
    ]
    return fc.pdf_from_objects(objs)


def object_stream(body: bytes) -> bytes:
    packed = zlib.compress(b"7 0 " + body)
    head = b"<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length %d >>" % len(packed)
    return head + b"\nstream\n" + packed + b"\nendstream"


# ------------------------------------------------------------------------------- polyglots
@pytest.mark.parametrize(
    "data",
    [
        PDF + zip_bytes(),
        PDF + zip_bytes(("META-INF/MANIFEST.MF", "a/Main.class")),  # PDF + JAR
        PNG + zip_bytes(),
        JPEG + zip_bytes(),
    ],
    ids=["pdf+zip", "pdf+jar", "png+zip", "jpeg+zip"],
)
def test_a_file_that_is_also_a_zip_is_refused(data):
    assert zipfile.is_zipfile(io.BytesIO(data)), "the sample must really open as a ZIP"
    assert code_of(data) == "polyglot_file"


def test_markup_a_browser_would_sniff_is_refused():
    text = fc._png_chunk(b"tEXt", b"Comment\x00<script>alert(1)</script>")
    png = PNG[:33] + text + PNG[33:]
    assert code_of(png) == "polyglot_file"
    assert code_of(b"%PDF-1.7\n%<html><body>\n" + PDF[9:]) == "polyglot_file"


@pytest.mark.parametrize(
    "data",
    [b"<html><body>hi</body></html>", b'<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
    ids=["html", "svg"],
)
def test_html_or_svg_disguised_as_a_picture_is_not_a_picture(data):
    assert code_of(data) == "unsupported_file_type"


def test_data_after_the_end_of_a_pdf_or_png_is_refused_past_one_kib():
    assert code_of(PDF + b"\n" + b"A" * 2000) == "polyglot_file"
    assert code_of(PDF + JPEG) == "polyglot_file"
    assert code_of(PNG + b"B" * 2000) == "polyglot_file"
    assert code_of(PDF + b"\x00" * 5000 + b"\r\n") is None, "padding is not data"
    assert code_of(PDF + b"% a short note\n") is None
    assert code_of(PNG + b"C" * 100) is None


def test_a_jpeg_may_carry_data_after_its_end_as_motion_photos_do():
    assert code_of(JPEG + b"\x00\x00\x00\x18ftypmp42" + bytes(range(256)) * 40) is None


# ------------------------------------------------------------------------- active PDF content
@pytest.mark.parametrize(
    "data",
    [
        pdf_with(b"<< /S /JavaScript /JS (app.alert(1)) >>", catalog=b"/OpenAction 5 0 R"),
        pdf_with(b"<< /S /Launch /F (calc.exe) >>", catalog=b"/OpenAction 5 0 R"),
        pdf_with(b"<< /S /L#61unch /F (calc.exe) >>", catalog=b"/OpenAction 5 0 R"),
        pdf_with(b"<< /Names [(a.exe) 6 0 R] >>", b"<< /Type /Filespec >>",
                 catalog=b"/Names << /EmbeddedFiles 5 0 R >>"),
        pdf_with(b"<< /S /SubmitForm /F (https://example.invalid) >>"),
        pdf_with(object_stream(b"<< /S /JavaScript /JS (app.alert(1)) >>")),
    ],
    ids=["openaction-js", "launch", "hex-escaped-launch", "embedded-file", "submit-form",
         "js-in-object-stream"],
)  # fmt: skip
def test_a_pdf_with_active_content_is_refused(data):
    assert code_of(data) == "active_content"


def test_pdfium_finds_document_javascript_the_byte_check_missed(monkeypatch):
    monkeypatch.setattr(upload_check, "check_pdf_syntax", lambda data: None)
    data = pdf_with(
        b"<< /S /JavaScript /JS (app.alert(1)) >>",
        b"<< /Names [(a) 5 0 R] >>",
        catalog=b"/Names << /JavaScript 6 0 R >>",
    )
    assert code_of(data) == "active_content"


def test_names_in_page_content_and_plain_actions_are_not_active():
    assert code_of(pdf_with(b"<< /S /URI /URI (https://example.invalid) >>")) is None
    assert (
        code_of(pdf_with(b"<< /S /GoTo /D [4 0 R /Fit] >>", catalog=b"/OpenAction 5 0 R")) is None
    )


# ----------------------------------------------------------------------- bombs and big counts
def test_a_small_file_with_a_huge_pixel_count_is_refused_from_its_header():
    bomb = fc.bilevel_png(60000, 60000, rows_written=10)
    assert len(bomb) < 64 * 1024
    assert code_of(bomb) == "unreadable_file"


def test_a_pdf_with_too_many_objects_or_streams_is_refused(monkeypatch):
    monkeypatch.setattr(upload_check, "MAX_PDF_OBJECTS", 3)
    assert code_of(PDF) == "unreadable_file"
    monkeypatch.setattr(upload_check, "MAX_PDF_OBJECTS", 100)
    monkeypatch.setattr(upload_check, "MAX_PDF_STREAMS", 0)
    assert code_of(PDF) == "unreadable_file"


def test_limit_decoders_makes_pillow_refuse_past_the_cap(monkeypatch):
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", Image.MAX_IMAGE_PIXELS)
    monkeypatch.setenv("OPENCV_IO_MAX_IMAGE_PIXELS", "0")
    big = fc.bilevel_png(9000, 8000)  # 72 MP: past the cap, below Pillow's own error level
    with warnings.catch_warnings():
        limit_decoders()
        assert Image.MAX_IMAGE_PIXELS == upload_check.MAX_PIXELS
        assert os.environ["OPENCV_IO_MAX_IMAGE_PIXELS"] == str(upload_check.MAX_PIXELS)
        with pytest.raises(Image.DecompressionBombWarning):
            Image.open(io.BytesIO(big))


# --------------------------------------------------------------------------------- file names
@pytest.mark.parametrize(
    ("name", "ctype", "refused"),
    [
        ("statement.pdf", "application/pdf", False),
        ("IMG_0001.JPG", "image/jpeg", False),
        ("photo.jpeg", "image/jpeg", False),
        ("scan", "image/png", False),
        ("IMG_0001.HEIC", "image/jpeg", False),
        ("report.2025", "application/pdf", False),
        ("photo.png", "image/jpeg", True),
        ("statement.pdf", "image/png", True),
        ("invoice.html", "application/pdf", True),
        ("drawing.svg", "image/png", True),
        ("a.pdf.exe", "application/pdf", True),
        ("bundle.zip", "application/pdf", True),
    ],
)
def test_names_of_another_or_an_active_type_are_refused(name, ctype, refused):
    assert name_refused(name, ctype) is refused


# ------------------------------------------------------------------- the stored object's checks
class FakeStorage:
    """``head`` says what ``size`` says; ``get`` gives ``data`` or fails the test."""

    def __init__(self, size: int, data: bytes | None = None):
        self.size, self.data, self.gets = size, data, 0

    def head(self, key: str) -> dict:
        return {"ContentLength": self.size}

    def get(self, key: str) -> bytes:
        self.gets += 1
        assert self.data is not None, "the object must not be downloaded"
        return self.data


def inspector(storage: FakeStorage, gate: MalwareGate | None = None) -> UploadInspector:
    return UploadInspector(replace(Settings()), storage, gate)  # type: ignore[arg-type]


def gate(scanner: CountingScanner) -> MalwareGate:
    flags = FlagStore()
    flags.set_rule(MALWARE_SCAN, FlagRule(everyone=True))
    return MalwareGate(flags, scanner)


def test_an_oversized_object_is_413_from_its_head_without_downloading_it():
    storage = FakeStorage(5 * GIB)
    pages, problem = inspector(storage).inspect(StoredUpload("k", 1000, "application/pdf", "d"))
    assert problem is not None
    assert (problem.status, problem.code) == (413, "file_too_large")
    assert storage.gets == 0
    assert pages == 0


def test_the_malware_scan_runs_before_any_parser(monkeypatch):
    monkeypatch.setattr(
        "docscan.services.uploads.inspect_upload",
        lambda *a: pytest.fail("parsed before the malware scan"),
    )
    data = b"%PDF-1.4\n" + eicar()
    found = gate(CountingScanner(Verdict("Win.Test.EICAR_HDB-1")))
    upload = StoredUpload("k", len(data), "application/pdf", "d")
    _, problem = inspector(FakeStorage(len(data), data), found).inspect(upload)
    assert problem is not None
    assert (problem.status, problem.code) == (422, "malware_detected")
    with pytest.raises(MalwareScanUnavailable):
        inspector(FakeStorage(len(data), data), gate(CountingScanner(down=True))).inspect(upload)


def test_a_clean_file_passes_the_gate_and_the_checks():
    scanner = CountingScanner()
    upload = StoredUpload("k", len(PDF), "application/pdf", "d")
    assert inspector(FakeStorage(len(PDF), PDF), gate(scanner)).inspect(upload) == (1, None)
    assert scanner.calls == 1
