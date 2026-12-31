"""The caller's documents for the "export my data" file (M14, GDPR art. 15 and 20):
:class:`ExportService` refuses delegates (the router is ``docscan.api.export``). Ids, metadata,
short-lived download links and, within limits, the recognised text and the values of every
extraction (``docscan.services.export_parts``) leave: never the bytes."""

from __future__ import annotations

import logging
import uuid
from typing import Any

from docscan.authz import Allow, Deny, Resource
from docscan.logs import ctx
from docscan.models.envelope import DATA_KEY_ID
from docscan.models.principal import Principal
from docscan.pipeline.brokercsv import CONTENT_TYPE as IMPORTED_CONTENT_TYPE
from docscan.repositories.db import Database
from docscan.schemas.problems import ProblemError
from docscan.services.audit import DecisionAuditor
from docscan.services.datakeys import SealedObjects
from docscan.services.export_parts import ExportLimits, ExportParts

log = logging.getLogger("docscan.export")

EXTENSIONS = {"application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png"}
# an object exists only after the upload was accepted: rejected uploads are deleted
NO_OBJECT_STATUSES = frozenset({"awaiting_upload", "rejected"})


def _iso(value: Any) -> str:
    return value.isoformat() if value else ""


def _has_object(doc: dict[str, Any]) -> bool:
    """A document from a CSV import (K19) never had an object, only values."""
    return doc["status"] not in NO_OBJECT_STATUSES and doc["content_type"] != IMPORTED_CONTENT_TYPE


class ExportService:
    """Lists the documents of one owner with a pre-signed GET link to each stored original, then
    fills in the parts that fit."""

    def __init__(
        self,
        db: Database,
        objects: SealedObjects,
        limits: ExportLimits,
        audit: DecisionAuditor | None = None,
    ):
        self.db, self.storage, self.objects, self.audit = db, objects.storage, objects, audit
        self.limits, self.ttl = limits, limits.link_ttl_seconds

    def export(self, principal: Principal) -> dict[str, Any]:
        # account.export is in person: a delegate is refused; either way a decision record (PV08)
        decision = (
            Deny("owner_in_person_required") if principal.is_delegated else Allow("owner", "owner")
        )
        if self.audit is not None:
            account = Resource("account", principal.subject, principal.subject)
            self.audit.record(principal, "account.export", account, decision)
        if isinstance(decision, Deny):
            raise ProblemError(403, decision.reason, "Not allowed")
        rows = sorted(
            self.db.documents_of_owner(principal.subject),
            key=lambda d: (d["created_at"], str(d["id"])),
        )
        parts = ExportParts(self.db, self.objects, self.limits)  # its clock starts here
        documents = [self._view(d) for d in rows]  # every document and original first
        for doc, view in zip(rows, documents, strict=True):
            view.update(parts.of(doc, _has_object(doc)))
        short = sum(bool(view["leftOut"]) for view in documents)
        log.info("data exported", extra=ctx(documents=len(documents), short=short))
        return {"documents": documents, "complete": short == 0}

    def _view(self, doc: dict[str, Any]) -> dict[str, Any]:
        has_object = _has_object(doc)
        return {
            "documentId": str(doc["id"]),
            "caseId": doc["case_id"],
            "taxYear": doc["tax_year"],
            "status": doc["status"],
            "docType": doc["doc_type"],
            "pageCount": doc["page_count"],
            "size": doc["size"],
            "contentType": doc["content_type"],
            "createdAt": _iso(doc["created_at"]),
            "updatedAt": _iso(doc["updated_at"]),
            "downloadUrl": self._link(doc) if has_object else None,
            "downloadExpiresInSeconds": self.ttl if has_object else None,
        }

    def _link(self, doc: dict[str, Any]) -> str:
        ext = EXTENSIONS.get(doc["content_type"], "bin")
        name = f"taxfiller-{doc['id']}.{ext}"
        if doc.get("object_key_id") != DATA_KEY_ID:
            return self.storage.presign_get(doc["storage_key"], self.ttl, name)
        # AC09: a sealed original is opened here and a plain copy is linked under an unguessable
        # key; the worker's cleanup removes copies once their links have expired
        key = self.storage.export_copy_key(uuid.uuid4().hex, doc["id"])
        self.storage.put(key, self.objects.read(doc), doc["content_type"])
        return self.storage.presign_get(key, self.ttl, name)
