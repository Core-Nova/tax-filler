"""The upload checks of a firm file, as for a taxpayer document (``docscan.api.uploads``): name and
size at create; at ``complete`` size, malware scan (P08), magic bytes, content checks, page count
and the declared type."""

from __future__ import annotations

import logging
from typing import Any

from docscan.api.logs import ctx
from docscan.api.problems import ProblemError
from docscan.api.storage import ObjectMissingError
from docscan.api.uploads import (
    ALLOWED_TYPES,
    StoredUpload,
    UploadInspector,
    UploadProblem,
    name_refused,
)
from docscan.malware import MalwareScanUnavailable

log = logging.getLogger("docscan.firm.upload")


def creation_problem(uploads: UploadInspector, body: dict[str, Any]) -> ProblemError | None:
    """422 ``unsupported_content_type`` (type, or a name of another type), 413 when too big."""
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
