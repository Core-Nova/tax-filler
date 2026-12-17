"""``GET /v1/users/me/export``: the caller's documents for the "export my data" file (M14, GDPR
art. 15 and 20). The controller (this module's router) authenticates and refuses delegates; the use
case is :class:`ExportService`. Only ids, metadata and short-lived download links leave: never the
bytes, and never an extracted value or OCR text (those live in filing-service once confirmed)."""

from __future__ import annotations

import logging
import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response

from docscan.authz import Allow, Deny, Resource

from .audit import DecisionAuditor
from .auth import InvalidTokenError, Principal
from .datakeys import SealedObjects
from .db import Database
from .envelope import DATA_KEY_ID
from .logs import actor_var, ctx
from .problems import ProblemError, unauthenticated
from .storage import Storage

log = logging.getLogger("docscan.export")

EXTENSIONS = {"application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png"}
# an object exists only after the upload was accepted: rejected uploads are deleted
NO_OBJECT_STATUSES = frozenset({"awaiting_upload", "rejected"})


def _iso(value: Any) -> str:
    return value.isoformat() if value else ""


class ExportService:
    """Lists the documents of one owner with a pre-signed GET link to each stored original."""

    def __init__(
        self,
        db: Database,
        storage: Storage,
        link_ttl_seconds: int,
        audit: DecisionAuditor | None = None,
        objects: SealedObjects | None = None,
    ):
        self.db, self.storage, self.ttl, self.audit = db, storage, link_ttl_seconds, audit
        self.objects = objects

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
        documents = [self._view(d) for d in rows]
        log.info("data exported", extra=ctx(documents=len(documents)))
        return {"documents": documents}

    def _view(self, doc: dict[str, Any]) -> dict[str, Any]:
        has_object = doc["status"] not in NO_OBJECT_STATUSES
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
        if doc.get("object_key_id") != DATA_KEY_ID or self.objects is None:
            return self.storage.presign_get(doc["storage_key"], self.ttl, name)
        # AC09: a sealed original is opened here and a plain copy is linked under an unguessable
        # key; the worker's cleanup removes copies once their links have expired
        key = self.storage.export_copy_key(uuid.uuid4().hex, doc["id"])
        self.storage.put(key, self.objects.read(doc), doc["content_type"])
        return self.storage.presign_get(key, self.ttl, name)


def _principal(request: Request) -> Principal:
    """The caller, from the bearer token (same rules as the other endpoints)."""
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise unauthenticated()
    try:
        who = request.app.state.c.verifier.verify(token.strip())
    except InvalidTokenError:
        raise unauthenticated("invalid_token") from None
    actor_var.set(who.audit_actor)
    request.state.actor = who.audit_actor
    return who


router = APIRouter()


@router.get("/users/me/export")
def export_my_data(
    request: Request, response: Response, who: Annotated[Principal, Depends(_principal)]
) -> dict[str, Any]:
    c = request.app.state.c
    response.headers["Cache-Control"] = "no-store"
    objects = c.service.objects
    return ExportService(c.db, c.storage, c.settings.export_url_ttl, c.audit, objects).export(who)
