"""Document use cases. Everything here works on ids, keys and counts: no field value or OCR
text is ever written to a log."""

from __future__ import annotations

import hashlib
import io
import logging
import uuid
from functools import lru_cache
from typing import Any

import cv2
import numpy as np
import pypdfium2 as pdfium
from anyio import to_thread
from PIL import Image

from docscan.authz import Allow, Decision, Deny, Resource
from docscan.authz.catalogue import DELEGATE_SCOPES
from docscan.pipeline import ScanError, sniff
from docscan.templates import default_templates_dir

from .audit import DecisionAuditor
from .auth import DOCUMENTS_READ, DOCUMENTS_WRITE, Principal
from .bus import Bus
from .config import Settings
from .db import FINAL_STATUSES, Database
from .logs import ctx
from .problems import ProblemError, conflict, invalid, not_found
from .revoked import RevokedGrantCache
from .storage import ObjectMissingError, Storage

log = logging.getLogger("docscan.service")

ALLOWED_TYPES = {"application/pdf": "pdf", "image/jpeg": "jpeg", "image/png": "png"}
PAGE_DPI = 150
PAGE_MAX_SIDE = 2000
DOC_TYPE_HINT_MAX = 64


@lru_cache(maxsize=1)
def template_set_version() -> str:
    """Hash of every template file: changes whenever a template does, so results can be redone."""
    h = hashlib.sha256()
    for p in sorted(default_templates_dir().glob("*/*.yaml")):
        if p.name.endswith(".example.yaml"):
            continue
        h.update(p.relative_to(default_templates_dir()).as_posix().encode())
        h.update(p.read_bytes())
    return h.hexdigest()[:16]


def file_kind(data: bytes) -> str:
    """``pdf`` | ``jpeg`` | ``png`` by magic bytes."""
    kind = sniff(data)  # raises ScanError
    if kind == "pdf":
        return "pdf"
    return "png" if data[:4] == b"\x89PNG" else "jpeg"


def _iso(dt) -> str:
    return dt.isoformat() if dt else ""


def scope_decision(
    principal: Principal,
    scope: str,
    tax_year: int | None,
    revoked: frozenset[str] = frozenset(),
) -> Decision:
    """The caller's own data (owner), or a delegate within the grant's scope and years whose
    grant was not revoked since the token was issued (PV11, ``grant_expired``)."""
    if not principal.is_delegated:
        return Allow("owner", "owner")
    if scope not in principal.scopes:
        return Deny("permission_missing")
    if principal.delegation_id is not None and principal.delegation_id in revoked:
        return Deny("grant_expired")
    if tax_year is not None and tax_year not in principal.tax_years:
        return Deny("grant_year_mismatch")
    return Allow("delegate", "delegate")


def document_decision(
    principal: Principal,
    doc: dict[str, Any] | None,
    scope: str,
    revoked: frozenset[str] = frozenset(),
) -> Decision:
    """As :func:`scope_decision` on a stored document; someone else's or none: not_found."""
    if doc is None or principal.subject != doc["owner_id"]:
        return Deny("not_found")
    return scope_decision(principal, scope, doc["tax_year"], revoked)


class DocumentService:
    def __init__(
        self,
        settings: Settings,
        db: Database,
        storage: Storage,
        bus: Bus | None,
        audit: DecisionAuditor | None = None,
        revoked: RevokedGrantCache | None = None,
    ):
        self.s, self.db, self.storage, self.bus, self.audit = settings, db, storage, bus, audit
        self.revoked = revoked

    def _revoked_ids(self) -> frozenset[str]:
        return self.revoked.ids() if self.revoked is not None else frozenset()

    # ---------------------------------------------------------------- authorization
    def _record(
        self, principal: Principal, scope: str, resource: Resource, decision: Decision
    ) -> None:
        """Every decision leaves a decision record (PV08); may refuse with 503 audit_unavailable."""
        if self.audit is not None:
            self.audit.record(principal, DELEGATE_SCOPES[scope], resource, decision)

    def _refuse_revoked_grant(self, principal: Principal, scope: str, doc_id: str) -> None:
        """A delegate whose grant was revoked (PV11): 403 ``grant_expired`` for every document,
        before any lookup, so the answer says nothing about the document."""
        if not principal.is_delegated or principal.delegation_id not in self._revoked_ids():
            return
        resource = Resource("document", doc_id, principal.subject)
        self._record(principal, scope, resource, Deny("grant_expired"))
        raise ProblemError(403, "grant_expired", "Not allowed")

    def _load(self, principal: Principal, doc_id: str, scope: str) -> dict[str, Any]:
        """Strangers and everything a delegate may not touch look the same: 404; a revoked grant
        is 403 ``grant_expired``."""
        self._refuse_revoked_grant(principal, scope, doc_id)
        try:
            did = uuid.UUID(doc_id)
        except ValueError:
            self._record(principal, scope, Resource("document", doc_id), Deny("not_found"))
            raise not_found() from None
        doc = self.db.get_document(did)
        resource = Resource(
            "document",
            str(did),
            doc["owner_id"] if doc else None,
            doc["tax_year"] if doc else None,
        )
        decision = document_decision(principal, doc, scope, self._revoked_ids())
        self._record(principal, scope, resource, decision)
        if doc is None or isinstance(decision, Deny):
            raise not_found()
        return doc

    def _require_scope(self, principal: Principal, scope: str, resource: Resource) -> None:
        """A delegate outside its grant: 403 with the catalogue's deny reason as `code` (PV07)."""
        decision = scope_decision(principal, scope, resource.tax_year, self._revoked_ids())
        self._record(principal, scope, resource, decision)
        if isinstance(decision, Deny):
            raise ProblemError(403, decision.reason, "Not allowed")

    # ---------------------------------------------------------------- create
    def create(
        self,
        principal: Principal,
        *,
        case_id: str,
        tax_year: int,
        type_hint: str | None,
        content_type: str,
        size: int,
    ) -> dict[str, Any]:
        case = Resource("case", case_id, principal.subject, tax_year)
        self._require_scope(principal, DOCUMENTS_WRITE, case)
        if content_type not in ALLOWED_TYPES:
            raise invalid("unsupported_content_type", "Only PDF, JPEG and PNG are accepted")
        if size <= 0 or size > self.s.max_bytes:
            raise invalid("file_too_large", "The file is larger than 20 MB")
        doc = self.db.insert_document(
            owner_id=principal.subject,
            case_id=case_id,
            tax_year=tax_year,
            doc_type_hint=type_hint,
            storage_key_for=lambda i: self.storage.original_key(principal.subject, i),
            size=size,
            content_type=content_type,
            actor_id=principal.audit_actor,
        )
        url = self.storage.presign_put(doc["storage_key"], content_type, size)
        log.info("document created", extra=ctx(documentId=str(doc["id"]), taxYear=tax_year))
        return {
            "documentId": str(doc["id"]),
            "uploadUrl": url,
            "expiresInSeconds": self.s.upload_url_ttl,
            "method": "PUT",
            "headers": {"Content-Type": content_type},
        }

    # ---------------------------------------------------------------- complete
    def validate_upload(self, doc: dict[str, Any]) -> int:
        """Check the stored object. Returns the page count; raises ProblemError (and rejects the
        document, deleting the object) when it is not acceptable."""
        key = doc["storage_key"]
        try:
            head = self.storage.head(key)
        except ObjectMissingError:
            raise conflict("upload_missing", "The file has not been uploaded") from None
        problem: tuple[str, str] | None = None
        size = int(head["ContentLength"])
        pages = 1
        if size != doc["size"] or size > self.s.max_bytes:
            problem = ("size_mismatch", "The uploaded file does not match the declared size")
        else:
            data = self.storage.get(key)
            try:
                kind = file_kind(data)
            except ScanError:
                kind = None
            if kind is None or ALLOWED_TYPES.get(doc["content_type"]) != kind:
                problem = ("unsupported_file_type", "The file is not a PDF, JPEG or PNG")
            elif kind == "pdf":
                try:
                    pdf = pdfium.PdfDocument(data)
                    try:
                        pages = len(pdf)
                    finally:
                        pdf.close()
                except Exception:
                    problem = ("unreadable_file", "The PDF could not be read")
                else:
                    if pages > self.s.max_pages:
                        problem = ("too_many_pages", "The document has more than 30 pages")
                    elif pages < 1:
                        problem = ("unreadable_file", "The PDF has no pages")
            elif cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR) is None:
                problem = ("unreadable_file", "The image could not be decoded")
        if problem:
            self.db.transition(doc["id"], "rejected", failure_reason=problem[0])
            self.storage.delete_prefix(self.storage.document_prefix(doc["owner_id"], doc["id"]))
            log.info("upload rejected", extra=ctx(documentId=str(doc["id"]), reason=problem[0]))
            raise ProblemError(422, problem[0], problem[1])
        return pages

    async def complete(self, principal: Principal, doc_id: str) -> dict[str, Any]:
        doc = await to_thread.run_sync(self._load, principal, doc_id, DOCUMENTS_WRITE)
        status = doc["status"]
        if status == "awaiting_upload":
            pages = await to_thread.run_sync(self.validate_upload, doc)
            self.db.transition(doc["id"], "uploaded", from_=("awaiting_upload",), page_count=pages)
            status = "uploaded"
        elif status == "rejected":
            raise ProblemError(422, doc["failure_reason"] or "rejected", "Document rejected")
        if status == "uploaded":
            # queued only once the job is on the stream: a failed publish leaves "uploaded" and the
            # client may call complete again
            await self._publish_scan(doc, principal)
            self.db.transition(doc["id"], "queued", from_=("uploaded",))
        elif status in {"queued", "reading"}:
            # "Try again": a young job is left alone, an old one is put back
            await requeue_if_stuck(self.s, self.db, self.bus, doc["id"])
        return {"documentId": str(doc["id"]), "status": self.db.get_document(doc["id"])["status"]}

    async def _publish_scan(self, doc: dict[str, Any], principal: Principal) -> None:
        assert self.bus is not None
        job = {"documentId": str(doc["id"])}
        try:
            await self.bus.publish(self.s.scan_subject, job, msg_id=f"scan:{doc['id']}")
            await self.bus.publish(
                self.s.event_subject("uploaded"),
                {
                    "documentId": str(doc["id"]),
                    "ownerId": doc["owner_id"],
                    "caseId": doc["case_id"],
                    "taxYear": doc["tax_year"],
                    "actorId": principal.audit_actor,
                },
                msg_id=f"uploaded:{doc['id']}",
            )
        except Exception as exc:
            log.error("could not enqueue scan", extra=ctx(documentId=str(doc["id"])))
            raise ProblemError(503, "queue_unavailable", "Try again shortly") from exc

    # ---------------------------------------------------------------- read
    def public_view(self, doc: dict[str, Any], include_fields: bool = True) -> dict[str, Any]:
        view: dict[str, Any] = {
            "documentId": str(doc["id"]),
            "caseId": doc["case_id"],
            "taxYear": doc["tax_year"],
            "status": doc["status"],
            "docType": doc["doc_type"],
            "typeHint": doc["doc_type_hint"],
            "pageCount": doc["page_count"],
            "failureReason": doc["failure_reason"],
            "templateSetVersion": doc["template_set_version"],
            "createdAt": _iso(doc["created_at"]),
            "updatedAt": _iso(doc["updated_at"]),
            "attempts": doc["attempts"],
        }
        if include_fields and doc["status"] in {"done", "needs_review"}:
            ext = self.db.get_extraction(doc["id"])
            result = ext["result_json"] if ext else {}
            view["layout"] = result.get("layout")
            view["fields"] = result.get("fields", [])
            view["missingRequired"] = result.get("missing_required", [])
            view["checks"] = result.get("checks", [])
        return view

    def get(self, principal: Principal, doc_id: str) -> dict[str, Any]:
        return self.public_view(self._load(principal, doc_id, DOCUMENTS_READ))

    def list(self, principal: Principal, case_id: str | None) -> list[dict[str, Any]]:
        self._require_scope(
            principal, DOCUMENTS_READ, Resource("case", case_id or "-", principal.subject)
        )
        years = set(principal.tax_years) if principal.is_delegated else None
        docs = self.db.list_documents(principal.subject, case_id, years)
        return [self.public_view(d, include_fields=False) for d in docs]

    # ---------------------------------------------------------------- page images
    def page_png(self, principal: Principal, doc_id: str, n: int) -> bytes:
        doc = self._load(principal, doc_id, DOCUMENTS_READ)
        if doc["status"] in {"awaiting_upload", "rejected"} or doc["page_count"] is None:
            raise not_found("page_not_found")
        if n < 0 or n >= doc["page_count"]:
            raise not_found("page_not_found")
        stored = self.storage.page_key(doc["storage_key"], n)
        try:
            return self.storage.get(stored)  # the straightened page the pipeline read
        except ObjectMissingError:
            pass
        try:
            data = self.storage.get(doc["storage_key"])
        except ObjectMissingError:
            raise not_found("page_not_found") from None
        return render_page_png(data, n)

    # ---------------------------------------------------------------- delete
    async def delete(self, principal: Principal, doc_id: str) -> None:
        doc = await to_thread.run_sync(self._load, principal, doc_id, DOCUMENTS_WRITE)
        await to_thread.run_sync(self.purge, doc)
        if self.bus is not None:
            try:
                await self.bus.publish(
                    self.s.event_subject("deleted"),
                    {
                        "documentId": str(doc["id"]),
                        "ownerId": doc["owner_id"],
                        "caseId": doc["case_id"],
                        "taxYear": doc["tax_year"],
                        "actorId": principal.audit_actor,
                    },
                    msg_id=f"deleted:{doc['id']}",
                )
            except Exception:
                log.warning(
                    "could not publish document.deleted", extra=ctx(documentId=str(doc["id"]))
                )

    def purge(self, doc: dict[str, Any]) -> None:
        """Delete the object(s) first, then the rows: a crash leaves a row that can be retried."""
        self.storage.delete_prefix(self.storage.document_prefix(doc["owner_id"], doc["id"]))
        self.db.delete_document(doc["id"])
        log.info("document deleted", extra=ctx(documentId=str(doc["id"])))


# ------------------------------------------------------------------------- rendering helpers
def _png(img: Image.Image) -> bytes:
    if max(img.size) > PAGE_MAX_SIDE:
        img.thumbnail((PAGE_MAX_SIDE, PAGE_MAX_SIDE))
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=False)
    return buf.getvalue()


def array_to_png(arr: np.ndarray) -> bytes:
    return _png(Image.fromarray(arr))


def render_page_png(data: bytes, n: int) -> bytes:
    if file_kind(data) == "pdf":
        pdf = pdfium.PdfDocument(data)
        try:
            return _png(pdf[n].render(scale=PAGE_DPI / 72).to_pil().convert("RGB"))
        finally:
            pdf.close()
    return _png(Image.open(io.BytesIO(data)).convert("RGB"))


async def requeue_if_stuck(settings: Settings, db: Database, bus: Bus | None, doc_id: Any) -> str:
    """Put a document that has been queued or reading for too long back on the scan subject with a
    new de-duplication id, or fail it with ``processing_timeout`` once its attempts are used up.
    Returns ``fresh`` | ``requeued`` | ``exhausted``."""
    outcome, row = await to_thread.run_sync(
        db.claim_requeue, doc_id, settings.stuck_after_seconds, settings.max_scan_attempts
    )
    if row is None or bus is None:
        return outcome
    if outcome == "requeued":
        await bus.publish(
            settings.scan_subject,
            {"documentId": str(row["id"])},
            msg_id=f"scan:{row['id']}:{row['attempts']}",
        )
        log.info(
            "stuck document re-queued",
            extra=ctx(documentId=str(row["id"]), attempt=row["attempts"]),
        )
    else:
        tsv = template_set_version()
        await to_thread.run_sync(
            lambda: db.transition(row["id"], "failed", template_set_version=tsv)
        )
        await bus.publish(
            settings.event_subject("failed"),
            {
                "documentId": str(row["id"]),
                "ownerId": row["owner_id"],
                "caseId": row["case_id"],
                "taxYear": row["tax_year"],
                "actorId": row["actor_id"],
                "templateSetVersion": tsv,
                "status": "failed",
                "reason": "processing_timeout",
            },
            msg_id=f"failed:{row['id']}:{tsv}",
        )
        log.info("stuck document failed", extra=ctx(documentId=str(row["id"])))
    return outcome


def is_final(status: str) -> bool:
    return status in FINAL_STATUSES
