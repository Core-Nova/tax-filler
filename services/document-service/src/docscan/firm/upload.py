"""Checks an uploaded object as the taxpayer upload does (docscan.api.service.validate_upload):
declared size, magic bytes against the declared type, a readable PDF of at most 30 pages or a
decodable image (docscan.upload_check)."""

from __future__ import annotations

from docscan.api.config import Settings
from docscan.api.service import ALLOWED_TYPES
from docscan.api.storage import Storage
from docscan.upload_check import UploadRejected, inspect_upload

Problem = tuple[str, str]


def inspect(
    settings: Settings, storage: Storage, key: str, size: int, content_type: str
) -> tuple[int, Problem | None]:
    """Page count and the problem, if any (raises ObjectMissingError when nothing was put)."""
    head = storage.head(key)
    if int(head["ContentLength"]) != size or size > settings.max_bytes:
        return 0, ("size_mismatch", "The uploaded file does not match the declared size")
    data = storage.get(key)
    try:
        kind, pages = inspect_upload(data, settings.max_pages)
    except UploadRejected as exc:
        return 0, (exc.code, exc.message)
    if ALLOWED_TYPES.get(content_type) != kind:
        return 0, ("unsupported_file_type", "The file is not a PDF, JPEG or PNG")
    return pages, None
