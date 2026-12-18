"""The checks every uploaded object passes at ``complete`` (taxpayer documents and firm files), in
order (P08):

1. size from the object's head only: past ``max_bytes`` is 413 ``file_too_large`` and nothing is
   downloaded; another size than declared is 422 ``size_mismatch``;
2. malware scan (ClamAV, ``clients.malware``) of the bytes before anything parses them: a finding
   is 422 ``malware_detected``; no verdict raises ``MalwareScanUnavailable`` (the caller answers 503
   and leaves the upload waiting, nothing is parsed);
3. ``upload_check.inspect_upload``: magic bytes, polyglots, active PDF content, decompression and
   pixel bombs, page count (422 with its code);
4. the declared content type must be the kind the bytes are.

Also the name check at create: a file name whose extension is another allowed type, or a type that
runs or renders (HTML, SVG, scripts, programs, archives), is refused."""

from __future__ import annotations

import logging
from dataclasses import dataclass

from docscan.clients.malware import MalwareGate
from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.logs import ctx
from docscan.pipeline.upload_check import UploadRejected, inspect_upload

log = logging.getLogger("docscan.uploads")

ALLOWED_TYPES = {"application/pdf": "pdf", "image/jpeg": "jpeg", "image/png": "png"}
EXTENSIONS = {
    "application/pdf": frozenset({"pdf"}),
    "image/jpeg": frozenset({"jpg", "jpeg", "jpe", "jfif"}),
    "image/png": frozenset({"png"}),
}
_KNOWN = frozenset().union(*EXTENSIONS.values())
# extensions of files that run, render as a page or carry other files
_ACTIVE_EXTENSIONS = frozenset(
    {
        "htm", "html", "xhtml", "shtml", "svg", "svgz", "xml", "xsl", "js", "mjs", "hta",
        "exe", "dll", "scr", "com", "bat", "cmd", "ps1", "vbs", "wsf", "msi", "lnk", "sh",
        "jar", "zip", "apk", "rar", "7z", "gz", "iso", "docm", "xlsm", "pptm",
    }
)  # fmt: skip


@dataclass(frozen=True)
class UploadProblem:
    status: int
    code: str
    message: str


@dataclass(frozen=True)
class StoredUpload:
    """The object to check and what was declared for it; ``subject`` is the flag targeting key."""

    key: str
    size: int
    content_type: str
    subject: str


def name_refused(filename: str | None, content_type: str) -> bool:
    """True for ``invoice.html`` declared as a PDF, ``scan.png`` declared as JPEG, ``a.pdf.exe``.
    A name without an extension, or with one that names no file type we know, passes."""
    if not filename or "." not in filename:
        return False
    ext = filename.rsplit(".", 1)[1].strip().lower()
    if ext in _ACTIVE_EXTENSIONS:
        return True
    return ext in _KNOWN and ext not in EXTENSIONS.get(content_type, frozenset())


class UploadInspector:
    """Runs the checks above. ``malware`` is wired by the application (``build_components``);
    without one nothing is scanned."""

    def __init__(self, settings: Settings, storage: Storage, malware: MalwareGate | None = None):
        self.s, self.storage, self.malware = settings, storage, malware

    def too_large(self) -> UploadProblem:
        limit = self.s.max_bytes // (1024 * 1024)
        return UploadProblem(413, "file_too_large", f"The file is larger than {limit} MB")

    def inspect(self, upload: StoredUpload) -> tuple[int, UploadProblem | None]:
        """Page count and the problem, if any. Raises ``ObjectMissingError`` (nothing was put)
        and ``MalwareScanUnavailable`` (scan on, no verdict)."""
        size = int(self.storage.head(upload.key)["ContentLength"])
        if size > self.s.max_bytes:
            return 0, self.too_large()
        if size != upload.size:
            return 0, UploadProblem(
                422, "size_mismatch", "The uploaded file does not match the declared size"
            )
        data = self.storage.get(upload.key)
        found = self.malware.check(data, upload.subject) if self.malware is not None else None
        if found:
            # the signature name is ClamAV's (no content, no file name); the id is the subject
            log.warning("malware found", extra=ctx(subject=upload.subject, signature=found))
            return 0, UploadProblem(422, "malware_detected", "The file was refused")
        try:
            kind, pages = inspect_upload(data, self.s.max_pages)
        except UploadRejected as exc:
            return 0, UploadProblem(422, exc.code, exc.message)
        if ALLOWED_TYPES.get(upload.content_type) != kind:
            return 0, UploadProblem(
                422, "unsupported_file_type", "The file is not a PDF, JPEG or PNG"
            )
        return pages, None
