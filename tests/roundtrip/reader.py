"""Reading a rendered form 2001 with document-service: text layer, and pages as pictures (M05)."""

from __future__ import annotations

import io
from pathlib import Path

from PIL import Image

from docscan.pipeline.engine import ScanResult, render_pdf_pages, scan
from docscan.pipeline.templates import Template

# the pages that carry the template's fields: Part IV and the appendices come first
SCANNED_PAGES = 5


def read_text_layer(pdf: Path, templates: list[Template]) -> ScanResult:
    """The PDF as the product receives it: its text layer is used, no OCR."""
    return scan(pdf.read_bytes(), pdf.name, templates=templates)


def picture_pdf(pdf: bytes, pages: int = SCANNED_PAGES) -> bytes:
    """The same pages as pictures in a PDF without a text layer (a printed and scanned return).

    ``scan`` then has to take the OCR path. The render is document-service's own (pdfium)."""
    images = [Image.fromarray(a) for a in render_pdf_pages(pdf)[:pages]]
    out = io.BytesIO()
    images[0].save(out, "PDF", save_all=True, append_images=images[1:])
    return out.getvalue()


def read_scanned(pdf: Path, templates: list[Template]) -> ScanResult:
    """The printout rasterised and read by Tesseract (no text layer)."""
    return scan(picture_pdf(pdf.read_bytes()), pdf.name, templates=templates)
