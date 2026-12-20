"""The text of a firm file for the sorting (AF12): the text layer of a born-digital PDF, else the
existing
Tesseract path (``docscan.pipeline.ocr``, local, no cloud) over the first pages. Only the first
``MAX_PAGES`` pages are read: a document is known by its first page.

``read_text`` has the shape the scan sandbox runs (``pipeline.sandbox``, K24): bytes and a file name
in, a small
picklable answer out, so the reading of an untrusted upload happens in the child with the time and
memory limits.
"""

from __future__ import annotations

import threading
from dataclasses import dataclass
from typing import Protocol

import cv2
import numpy as np
import pypdfium2 as pdfium

from docscan.pipeline import imaging, ocr, textlayer
from docscan.pipeline.engine import ScanError
from docscan.pipeline.ocr import OcrError
from docscan.pipeline.sandbox import ScanSandbox
from docscan.pipeline.upload_check import render_scale, sniff_kind
from docscan.pipeline.words import PageWords, group_lines

MAX_PAGES = 2
RENDER_DPI = 200
SANDBOX_TARGET = "docscan.firmsort.read:read_text"
SANDBOX_TIMEOUT_S = 180.0


@dataclass(frozen=True)
class TextRead:
    """Plain text, line by line, and where it came from (``text_layer`` or ``ocr``)."""

    text: str
    source: str
    pages: int


class TextReader(Protocol):
    def read(self, data: bytes, filename: str) -> TextRead: ...


def _lines(pages: list[PageWords]) -> str:
    return "\n".join(
        " ".join(w.text for w in line) for page in pages for line in group_lines(page.words)
    )


def _render_first_pages(pdf_bytes: bytes) -> list[np.ndarray]:
    pdf = pdfium.PdfDocument(pdf_bytes)
    try:
        out = []
        for index in range(min(len(pdf), MAX_PAGES)):
            width, height = pdf[index].get_size()
            pil = pdf[index].render(scale=render_scale(width, height, RENDER_DPI)).to_pil()
            out.append(np.asarray(pil.convert("L")))
        return out
    finally:
        pdf.close()


def _ocr(images: list[np.ndarray]) -> TextRead:
    pages = [ocr.ocr_page(imaging.preprocess(img), i) for i, img in enumerate(images)]
    return TextRead(_lines(pages), "ocr", len(pages))


def read_text(data: bytes, filename: str = "") -> TextRead:
    """Raises ``ocr.OcrError`` when Tesseract is missing and ``ScanError`` for a file it cannot
    read. A file that fails to decode, render or preprocess is a fact about the *file*: it is
    answered as ``ScanError`` so the sandbox child stays up (any other exception ends the child,
    the next read starts a new one, seconds each, and the parent calls it a host failure)."""
    try:
        return _read(data)
    except (ScanError, OcrError, MemoryError):
        raise
    except Exception as exc:
        raise ScanError(type(exc).__name__) from None


def _read(data: bytes) -> TextRead:
    kind = sniff_kind(data)
    if kind == "pdf":
        pages = textlayer.extract_pages(data, MAX_PAGES)
        if textlayer.has_usable_text_layer(pages):
            return TextRead(_lines(pages), "text_layer", len(pages))
        return _ocr(_render_first_pages(data))
    if kind in ("png", "jpeg"):
        image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError("could not decode image")
        return _ocr([image])
    raise ValueError("unsupported file type")


class InProcessReader:
    """Reads in this process (tests and tools)."""

    def read(self, data: bytes, filename: str) -> TextRead:
        return read_text(data, filename)


class SandboxedReader:
    """Reads in a child process with a time and memory limit; the child starts on first use."""

    def __init__(self, timeout: float = SANDBOX_TIMEOUT_S):
        self._timeout = timeout
        self._box: ScanSandbox | None = None
        self._lock = threading.Lock()

    def read(self, data: bytes, filename: str) -> TextRead:
        with self._lock:
            if self._box is None:
                self._box = ScanSandbox(timeout=self._timeout, target=SANDBOX_TARGET)
            box = self._box
        return box.scan(data, filename)  # type: ignore[return-value]

    def close(self) -> None:
        with self._lock:
            box, self._box = self._box, None
        if box is not None:
            box.close()
