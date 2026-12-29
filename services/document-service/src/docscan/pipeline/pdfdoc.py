"""The one place that opens a PDF with pdfium. pdfium is not thread-safe: two threads inside it,
even on different documents, corrupt the memory of the process. The API checks uploads and draws
page images on worker threads, so every use holds one lock for the whole process."""

from __future__ import annotations

import threading
from collections.abc import Iterator
from contextlib import contextmanager

import pypdfium2 as pdfium

_PDFIUM = threading.RLock()


@contextmanager
def open_pdf(data: bytes) -> Iterator[pdfium.PdfDocument]:
    """The opened document; no other thread uses pdfium until the block ends. Take plain values out
    of the block (sizes, arrays, Pillow images), never a page or a bitmap."""
    with _PDFIUM:
        pdf = pdfium.PdfDocument(data)
        try:
            yield pdf
        finally:
            pdf.close()
