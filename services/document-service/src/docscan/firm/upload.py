"""The upload checks of a firm file, as for a taxpayer document (``services.uploads``): name and
size at create; at ``complete`` size, malware scan (P08), magic bytes, content checks, page count
and the declared type."""

from __future__ import annotations

import logging
from typing import Any

from docscan.bankstatement import MAX_BYTES as STATEMENT_MAX_BYTES
from docscan.clients.malware import MalwareScanUnavailable
from docscan.clients.storage import ObjectMissingError
from docscan.logs import ctx
from docscan.schemas.problems import ProblemError
from docscan.services.uploads import (
    ALLOWED_TYPES,
    StoredUpload,
    UploadInspector,
    UploadProblem,
    name_refused,
)

log = logging.getLogger("docscan.firm.upload")


# AF41 (flag firm.bank_import): a bank statement may be sent as camt.053 (XML) or MT940 (text)
STATEMENT_TYPES = frozenset({"application/xml", "text/xml", "text/plain"})
STATEMENT_EXTENSIONS = frozenset({"xml", "sta", "mt940", "940", "swi", "txt"})


def is_statement_type(content_type: str) -> bool:
    return content_type in STATEMENT_TYPES


def statement_creation_problem(body: dict[str, Any], enabled: bool) -> ProblemError | None:
    """The statement-file counterpart of ``creation_problem``: only for the folder bank_statements,
    only while the flag is on, only a known name extension, at most ``STATEMENT_MAX_BYTES``."""
    name = body["name"]
    ext = name.rsplit(".", 1)[1].strip().lower() if "." in name else ""
    if (
        not enabled
        or body.get("kind") != "bank_statements"
        or ext not in STATEMENT_EXTENSIONS | {""}
    ):
        return ProblemError(422, "unsupported_content_type", "Only PDF, JPEG and PNG")
    if body["size"] > STATEMENT_MAX_BYTES:
        return ProblemError(413, "file_too_large", "The statement file is larger than 5 MB")
    return None


def creation_problem(
    uploads: UploadInspector, body: dict[str, Any], statements_on: bool = False
) -> ProblemError | None:
    """422 ``unsupported_content_type`` (type, or a name of another type), 413 when too big."""
    if is_statement_type(body["contentType"]):
        return statement_creation_problem(body, statements_on)
    if body["contentType"] not in ALLOWED_TYPES or name_refused(body["name"], body["contentType"]):
        return ProblemError(422, "unsupported_content_type", "Only PDF, JPEG and PNG")
    if body["size"] > uploads.s.max_bytes:
        too_large = uploads.too_large()
        return ProblemError(too_large.status, too_large.code, too_large.message)
    return None


def inspect(uploads: UploadInspector, row: dict[str, Any]) -> tuple[int, UploadProblem | None]:
    """Page count and the problem, if any; 409 ``upload_missing`` when nothing was put, 503
    ``malware_scan_unavailable`` when the scan is on and has no verdict (the file keeps waiting)."""
    upload = StoredUpload(row["storage_key"], row["size"], row["content_type"], str(row["id"]))
    try:
        return uploads.inspect(upload)
    except ObjectMissingError:
        raise ProblemError(409, "upload_missing", "The file has not been uploaded") from None
    except MalwareScanUnavailable:
        log.warning("malware scan unavailable", extra=ctx(fileId=str(row["id"])))
        raise ProblemError(503, "malware_scan_unavailable", "Try again shortly") from None


def inspect_statement(uploads: UploadInspector, row: dict[str, Any]) -> UploadProblem | None:
    """Size from the object's head (past the statement limit: 413, never read; another size than
    declared: 422) and the malware scan; the content is checked by the parsers. Raises as
    ``inspect`` does."""
    try:
        size = int(uploads.storage.head(row["storage_key"])["ContentLength"])
        if size > STATEMENT_MAX_BYTES:
            return UploadProblem(413, "file_too_large", "The statement file is larger than 5 MB")
        if size != row["size"]:
            return UploadProblem(422, "size_mismatch", "The uploaded file does not match")
        found = None
        if uploads.malware is not None:
            found = uploads.malware.check(uploads.storage.get(row["storage_key"]), str(row["id"]))
    except ObjectMissingError:
        raise ProblemError(409, "upload_missing", "The file has not been uploaded") from None
    except MalwareScanUnavailable:
        log.warning("malware scan unavailable", extra=ctx(fileId=str(row["id"])))
        raise ProblemError(503, "malware_scan_unavailable", "Try again shortly") from None
    if found:
        log.warning("malware found", extra=ctx(subject=str(row["id"]), signature=found))
        return UploadProblem(422, "malware_detected", "The file was refused")
    return None
