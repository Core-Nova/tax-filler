"""Cheap, header-level checks of an uploaded file before anything decodes it: kind by magic bytes,
picture size read from the header (a few KB can describe a gigapixel image), PDF page count and
page size, and PDF streams that inflate to absurd sizes. Pure functions on bytes; the API (at
``complete``) and the scan pipeline use the same checks, so what the API accepts the scan reads."""

from __future__ import annotations

import contextlib
import io
import re
import zlib
from collections.abc import Iterator

import pypdfium2 as pdfium
from PIL import Image

MAX_PIXELS = 64_000_000  # a 48 MP phone photo fits; 64 MP as BGR is about 190 MB
MAX_RENDER_PIXELS = 25_000_000  # a PDF page is drawn at most this large (A4 at 200 DPI is 3.9 MP)
MAX_STREAM_INFLATED = 48 * 1024 * 1024  # one PDF stream (an A4 RGB page at 300 DPI is 26 MB)
# All PDF streams of one file: 30 A4 pages scanned in colour at 300 DPI are 780 MB.
MAX_TOTAL_INFLATED = 800 * 1024 * 1024
_FIRST_CHUNK = 1024  # most false "stream" markers fail here, so they cost next to nothing
_CHUNK = 64 * 1024
MAX_PAGE_POINTS = 14_400.0  # the PDF limit of 200 inches; a page past it is not a document
_STREAM = re.compile(rb"stream\r?\n")


class UploadRejected(ValueError):
    """The file is not acceptable. ``code`` is the API problem code, ``message`` is safe to show."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message


def sniff_kind(data: bytes) -> str | None:
    """``pdf`` | ``png`` | ``jpeg`` by magic bytes, or None."""
    if data[:5] == b"%PDF-":
        return "pdf"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:3] == b"\xff\xd8\xff":
        return "jpeg"
    return None


def inspect_upload(data: bytes, max_pages: int) -> tuple[str, int]:
    """Returns ``(kind, page_count)`` or raises UploadRejected."""
    kind = sniff_kind(data)
    if kind is None:
        raise UploadRejected("unsupported_file_type", "The file is not a PDF, JPEG or PNG")
    if kind == "pdf":
        return kind, _inspect_pdf(data, max_pages)
    _check_image_size(data)
    return kind, 1


def _check_image_size(data: bytes) -> None:
    try:
        with Image.open(io.BytesIO(data)) as img:
            width, height = img.size
    except Exception as exc:  # PIL raises many types on a bad header, a bomb check included
        raise UploadRejected("unreadable_file", "The image could not be decoded") from exc
    if width < 1 or height < 1 or width * height > MAX_PIXELS:
        raise UploadRejected("unreadable_file", "The picture has too many pixels")


def _inspect_pdf(data: bytes, max_pages: int) -> int:
    _check_inflation(data)
    try:
        pdf = pdfium.PdfDocument(data)
    except Exception as exc:  # pypdfium2 raises PdfiumError, and others on odd input
        raise UploadRejected("unreadable_file", "The PDF could not be read") from exc
    try:
        pages = len(pdf)
        if pages < 1:
            raise UploadRejected("unreadable_file", "The PDF has no pages")
        if pages > max_pages:
            raise UploadRejected("too_many_pages", f"The document has more than {max_pages} pages")
        for index in range(pages):
            _check_page_size(pdf, index)
        return pages
    except UploadRejected:
        raise
    except Exception as exc:
        raise UploadRejected("unreadable_file", "The PDF could not be read") from exc
    finally:
        pdf.close()


def _check_page_size(pdf: pdfium.PdfDocument, index: int) -> None:
    width, height = pdf[index].get_size()
    if not (0 < width <= MAX_PAGE_POINTS and 0 < height <= MAX_PAGE_POINTS):
        raise UploadRejected("unreadable_file", "A page of the PDF has an impossible size")


def _check_inflation(data: bytes) -> None:
    """Refuse a PDF with a stream that inflates past the caps (a zip bomb in a PDF). Every marker
    is tried where it stands, without looking for its ``endstream``: a file full of markers stays
    linear, and a false marker cannot hide the real one behind it."""
    total = 0
    view = memoryview(data)
    for match in _STREAM.finditer(data):
        total += _inflated_size(view[match.end() :])
        if total > MAX_TOTAL_INFLATED:
            raise UploadRejected("unreadable_file", "The PDF expands to an unreasonable size")


def _inflated_size(body: memoryview) -> int:
    """Bytes the Flate stream at the start of ``body`` expands to; more than the per-stream cap is
    refused. What came out before an error counts too, since a PDF reader uses it (0 when it is
    not Flate data)."""
    size = 0
    with contextlib.suppress(zlib.error):
        for piece in _inflated_pieces(body):
            size += piece
            if size > MAX_STREAM_INFLATED:
                raise UploadRejected("unreadable_file", "The PDF expands to an unreasonable size")
    return size


def _inflated_pieces(body: memoryview) -> Iterator[int]:
    """Sizes of the inflated pieces, each at most 1 MiB, so that a bomb is never held in memory."""
    inflater = zlib.decompressobj()
    start, step = 0, _FIRST_CHUNK
    while start < len(body) and not inflater.eof:
        pending: bytes | memoryview = body[start : start + step]
        start, step = start + step, _CHUNK
        while pending and not inflater.eof:
            yield len(inflater.decompress(pending, _CHUNK * 16))
            pending = inflater.unconsumed_tail


def render_scale(width_pt: float, height_pt: float, dpi: int) -> float:
    """Pixels per point for ``dpi``, lowered so the page stays within MAX_RENDER_PIXELS."""
    scale = dpi / 72
    pixels = width_pt * height_pt * scale * scale
    if pixels > MAX_RENDER_PIXELS:
        scale *= (MAX_RENDER_PIXELS / pixels) ** 0.5
    return scale
