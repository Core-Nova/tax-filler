"""Checks an uploaded object as the taxpayer upload does (docscan.api.service.validate_upload):
declared size, magic bytes against the declared type, a readable PDF of at most 30 pages or a
decodable image."""

from __future__ import annotations

import cv2
import numpy as np
import pypdfium2 as pdfium

from docscan.api.config import Settings
from docscan.api.service import ALLOWED_TYPES, file_kind
from docscan.api.storage import Storage
from docscan.pipeline import ScanError

Problem = tuple[str, str]


def _pdf_pages(data: bytes, max_pages: int) -> tuple[int, Problem | None]:
    try:
        pdf = pdfium.PdfDocument(data)
    except Exception:
        return 0, ("unreadable_file", "The PDF could not be read")
    try:
        pages = len(pdf)
    finally:
        pdf.close()
    if pages < 1:
        return 0, ("unreadable_file", "The PDF has no pages")
    if pages > max_pages:
        return pages, ("too_many_pages", "The document has more than 30 pages")
    return pages, None


def inspect(
    settings: Settings, storage: Storage, key: str, size: int, content_type: str
) -> tuple[int, Problem | None]:
    """Page count and the problem, if any (raises ObjectMissingError when nothing was put)."""
    head = storage.head(key)
    if int(head["ContentLength"]) != size or size > settings.max_bytes:
        return 0, ("size_mismatch", "The uploaded file does not match the declared size")
    data = storage.get(key)
    try:
        kind = file_kind(data)
    except ScanError:
        kind = None
    if kind is None or ALLOWED_TYPES.get(content_type) != kind:
        return 0, ("unsupported_file_type", "The file is not a PDF, JPEG or PNG")
    if kind == "pdf":
        return _pdf_pages(data, settings.max_pages)
    if cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR) is None:
        return 0, ("unreadable_file", "The image could not be decoded")
    return 1, None
