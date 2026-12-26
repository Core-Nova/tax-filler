"""Document use cases. Everything here works on ids, keys and counts: no field value or OCR
text is ever written to a log."""

from __future__ import annotations

import hashlib
import io
import json
import logging
import uuid
from datetime import date
from functools import lru_cache
from typing import Any

import pypdfium2 as pdfium
from anyio import to_thread
from PIL import Image

from docscan.authz import Allow, Decision, Deny, Resource
from docscan.authz.catalogue import DELEGATE_SCOPES
from docscan.clients.bus import Bus
from docscan.clients.malware import MalwareScanUnavailable
from docscan.clients.storage import ObjectMissingError, Storage
from docscan.config import Settings
from docscan.flags import RECOGNIZED_TEXT, TAXPAYER_ACCESS, TAXPAYER_KEYS, FlagClient
from docscan.logs import ctx
from docscan.models.envelope import DATA_KEY_ID
from docscan.models.principal import DOCUMENTS_READ, DOCUMENTS_WRITE, Principal
from docscan.pipeline.adapters import current_adapter
from docscan.pipeline.engine import sniff
from docscan.pipeline.packs import pack_template_files
from docscan.pipeline.pagepng import to_png as _png
from docscan.pipeline.upload_check import render_scale
from docscan.repositories.db import FINAL_STATUSES, Database, one
from docscan.repositories.revoked_grants import RevokedGrantCache
from docscan.schemas.problems import ProblemError, conflict, invalid, not_found
from docscan.services.audit import DecisionAuditor
from docscan.services.datakeys import (
    TEXT_PART,
    DataKeyError,
    SealedObjects,
    build_taxpayer_keys,
)
from docscan.services.uploads import ALLOWED_TYPES, StoredUpload, UploadInspector, name_refused

log = logging.getLogger("docscan.service")

MALWARE_DETECTED = "malware_detected"
PAGE_DPI = 150
TEXT_STATUSES = frozenset({"done", "needs_review", "unknown"})
DOC_TYPE_HINT_MAX = 64


@lru_cache(maxsize=1)
def template_set_version() -> str:
    """Hash of every template file of the scanning country's packs (name within the country's
    folder and bytes): changes whenever a template does, so results can be redone."""
    h = hashlib.sha256()
    for name, path in pack_template_files(current_adapter().country):
        h.update(name.encode())
        h.update(path.read_bytes())
    return h.hexdigest()[:16]


def file_kind(data: bytes) -> str:
    """``pdf`` | ``jpeg`` | ``png`` by magic bytes."""
    kind = sniff(data)  # raises ScanError
    if kind == "pdf":
        return "pdf"
    return "png" if data[:4] == b"\x89PNG" else "jpeg"


def _iso(dt: date | None) -> str:
    return dt.isoformat() if dt else ""


def scope_decision(
    principal: Principal,
    scope: str,
    tax_year: int | None,
    revoked: frozenset[str] = frozenset(),
    tenancy: bool = False,
) -> Decision:
    """The caller's own data (owner), or a delegate within the grant's scope and years whose
    grant was not revoked since the token was issued (PV11, ``grant_expired``). With ``tenancy``
    (AC01, flag ``accountant.taxpayer_access``) also a custodian within its scopes: no grant, so no
    years; its workspace is checked on the record (:func:`document_decision`)."""
    if not principal.is_delegated:
        return Allow("owner", "owner")
    if scope not in principal.scopes:
        return Deny("permission_missing")
    if tenancy and principal.is_custodian:
        return Allow("custodian", "custodian")
    if principal.delegation_id is not None and principal.delegation_id in revoked:
        return Deny("grant_expired")
    if tax_year is not None and tax_year not in principal.tax_years:
        return Deny("grant_year_mismatch")
    return Allow("delegate", "delegate")


def taxpayer_of(doc: dict[str, Any]) -> str:
    """The taxpayer a document belongs to (AC01); ``owner_id`` for a row written before 0005."""
    taxpayer: str = doc.get("taxpayer_id") or doc["owner_id"]
    return taxpayer


def document_decision(
    principal: Principal,
    doc: dict[str, Any] | None,
    scope: str,
    revoked: frozenset[str] = frozenset(),
    tenancy: bool = False,
) -> Decision:
    """As :func:`scope_decision` on a stored document, decided by its taxpayer (AC01): another
    taxpayer's or none: not_found. With ``tenancy`` a custodian needs the document to be held by
    its workspace: a personal document is not_found, another workspace's ``workspace_mismatch``."""
    if doc is None or principal.subject != taxpayer_of(doc):
        return Deny("not_found")
    if tenancy and principal.is_custodian:
        if doc.get("workspace_id") is None:
            return Deny("not_found")
        if doc["workspace_id"] != principal.ws:
            return Deny("workspace_mismatch")
    return scope_decision(principal, scope, doc["tax_year"], revoked, tenancy)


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
        self.uploads = UploadInspector(settings, storage)  # the malware gate is wired in app
        self.flags: FlagClient | None = None  # wired in app (AC01, accountant.taxpayer_access)
        # AC09: originals and page images through the taxpayer's key (privacy.taxpayer_keys)
        self.keys = build_taxpayer_keys(settings, db)
        self.objects = SealedObjects(storage, self.keys)

    def _revoked_ids(self) -> frozenset[str]:
        return self.revoked.ids() if self.revoked is not None else frozenset()

    def _tenancy(self, principal: Principal) -> bool:
        """AC01: decide by the taxpayer's tenancy (custodian workspace); targeted by ``sub``."""
        return self.flags is not None and self.flags.enabled(TAXPAYER_ACCESS, principal.subject)

    def _sealing(self, principal: Principal) -> bool:
        """AC09: new uploads of this taxpayer go under ``taxpayers/<id>/`` sealed with its key."""
        return self.flags is not None and self.flags.enabled(TAXPAYER_KEYS, principal.subject)

    def _custodian_ws(self, principal: Principal) -> str | None:
        """The workspace a custodian's new document is held by; None for anyone else."""
        return principal.ws if principal.is_custodian and self._tenancy(principal) else None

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
            taxpayer_of(doc) if doc else None,
            doc["tax_year"] if doc else None,
            workspace=doc.get("workspace_id") if doc else None,
        )
        decision = document_decision(
            principal, doc, scope, self._revoked_ids(), self._tenancy(principal)
        )
        self._record(principal, scope, resource, decision)
        if doc is None or isinstance(decision, Deny):
            raise not_found()
        return doc

    def _require_scope(self, principal: Principal, scope: str, resource: Resource) -> None:
        """A delegate outside its grant: 403 with the catalogue's deny reason as `code` (PV07)."""
        decision = scope_decision(
            principal, scope, resource.tax_year, self._revoked_ids(), self._tenancy(principal)
        )
        self._record(principal, scope, resource, decision)
        if isinstance(decision, Deny):
            raise ProblemError(403, decision.reason, "Not allowed")

    def require_case_write(self, principal: Principal, case_id: str, tax_year: int) -> None:
        """May the caller add documents to this case (``documents:write``)? 403 with the deny
        reason otherwise; the decision is recorded. Used by the broker CSV import (K19)."""
        case = Resource("case", case_id, principal.subject, tax_year)
        self._require_scope(principal, DOCUMENTS_WRITE, case)

    def custodian_ws(self, principal: Principal) -> str | None:
        """The workspace a new document of this caller is held by (AC01); None for anyone else."""
        return self._custodian_ws(principal)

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
        filename: str | None = None,
    ) -> dict[str, Any]:
        case = Resource("case", case_id, principal.subject, tax_year)
        self._require_scope(principal, DOCUMENTS_WRITE, case)
        if content_type not in ALLOWED_TYPES or name_refused(filename, content_type):
            raise invalid("unsupported_content_type", "Only PDF, JPEG and PNG are accepted")
        if size <= 0:
            raise invalid("file_too_large", "The file is empty")
        if size > self.s.max_bytes:
            too_large = self.uploads.too_large()
            raise ProblemError(too_large.status, too_large.code, too_large.message)
        sealing = self._sealing(principal)
        key_for = self.storage.taxpayer_original_key if sealing else self.storage.original_key
        doc = self.db.insert_document(
            owner_id=principal.subject,
            case_id=case_id,
            tax_year=tax_year,
            doc_type_hint=type_hint,
            storage_key_for=lambda i: key_for(principal.subject, i),
            size=size,
            content_type=content_type,
            actor_id=principal.audit_actor,
            workspace_id=self._custodian_ws(principal),
            object_key_id=DATA_KEY_ID if sealing else None,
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
        """Check the stored object (``UploadInspector``). Returns the page count; raises
        ProblemError (and rejects the document, deleting the object) when it is not acceptable,
        503 ``malware_scan_unavailable`` (the document keeps waiting) when the scan has no
        verdict."""
        upload = StoredUpload(doc["storage_key"], doc["size"], doc["content_type"], str(doc["id"]))
        try:
            pages, problem = self.uploads.inspect(upload)
        except ObjectMissingError:
            raise conflict("upload_missing", "The file has not been uploaded") from None
        except MalwareScanUnavailable:
            log.warning("malware scan unavailable", extra=ctx(documentId=str(doc["id"])))
            raise ProblemError(503, "malware_scan_unavailable", "Try again shortly") from None
        if problem:
            self.db.transition(doc["id"], "rejected", failure_reason=problem.code)
            self.storage.delete_prefix(self.storage.object_prefix(doc["storage_key"]))
            log.info("upload rejected", extra=ctx(documentId=str(doc["id"]), reason=problem.code))
            raise ProblemError(problem.status, problem.code, problem.message)
        return pages

    async def complete(self, principal: Principal, doc_id: str) -> dict[str, Any]:
        doc = await to_thread.run_sync(self._load, principal, doc_id, DOCUMENTS_WRITE)
        status = doc["status"]
        if status == "awaiting_upload":
            try:
                pages = await to_thread.run_sync(self.validate_upload, doc)
            except ProblemError as exc:
                if exc.code == MALWARE_DETECTED:
                    await self._publish_rejected(doc, principal, MALWARE_DETECTED)
                raise
            self.db.transition(doc["id"], "uploaded", from_=("awaiting_upload",), page_count=pages)
            status = "uploaded"
        elif status == "rejected":
            raise ProblemError(422, doc["failure_reason"] or "rejected", "Document rejected")
        if status == "uploaded":
            # AC09: sealed before the scan job exists (the worker reads it through the key); a
            # repeat after a crash finds it sealed
            await to_thread.run_sync(self._seal_original, doc)
            # queued only once the job is on the stream: a failed publish leaves "uploaded" and the
            # client may call complete again
            await self._publish_scan(doc, principal)
            self.db.transition(doc["id"], "queued", from_=("uploaded",))
        elif status in {"queued", "reading"}:
            # "Try again": a young job is left alone, an old one is put back
            await requeue_if_stuck(self.s, self.db, self.bus, doc["id"])
        current = one(self.db.get_document(doc["id"]))
        return {"documentId": str(doc["id"]), "status": current["status"]}

    def _seal_original(self, doc: dict[str, Any]) -> None:
        try:
            self.objects.ensure_sealed(doc)
        except DataKeyError:
            log.error("original not sealed", extra=ctx(documentId=str(doc["id"])))
            raise ProblemError(503, "key_unavailable", "Try again shortly") from None

    async def _publish_scan(self, doc: dict[str, Any], principal: Principal) -> None:
        assert self.bus is not None
        job = {"documentId": str(doc["id"]), "country": self.s.scan_country}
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

    async def _publish_rejected(
        self, doc: dict[str, Any], principal: Principal, reason: str
    ) -> None:
        """``document.failed`` (status ``rejected``) for a refused upload: ids and the reason only,
        never the file, its name or what the scanner found. A failed publish is logged; the
        document is rejected either way."""
        if self.bus is None:
            return
        event = {
            "documentId": str(doc["id"]),
            "ownerId": doc["owner_id"],
            "caseId": doc["case_id"],
            "taxYear": doc["tax_year"],
            "actorId": principal.audit_actor,
            "status": "rejected",
            "reason": reason,
        }
        try:
            await self.bus.publish(
                self.s.event_subject("failed"), event, msg_id=f"failed:{doc['id']}:upload"
            )
        except Exception:
            log.warning("could not publish document.failed", extra=ctx(documentId=str(doc["id"])))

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
        workspace = self._custodian_ws(principal)
        years = set(principal.tax_years) if principal.is_delegated and workspace is None else None
        docs = self.db.list_documents(principal.subject, case_id, years, workspace)
        return [self.public_view(d, include_fields=False) for d in docs]

    # ---------------------------------------------------------------- page images
    def page_png(self, principal: Principal, doc_id: str, n: int) -> bytes:
        doc = self._load(principal, doc_id, DOCUMENTS_READ)
        if doc["status"] in {"awaiting_upload", "rejected"} or doc["page_count"] is None:
            raise not_found("page_not_found")
        if n < 0 or n >= doc["page_count"]:
            raise not_found("page_not_found")
        try:
            return self.objects.read(doc, f"page/{n}")  # the straightened page the pipeline read
        except ObjectMissingError:
            pass
        except DataKeyError:
            raise not_found("page_not_found") from None
        try:
            data = self.objects.read(doc)
        except (ObjectMissingError, DataKeyError):
            raise not_found("page_not_found") from None
        return render_page_png(data, n)

    # ---------------------------------------------------------------- recognised text
    def text(self, principal: Principal, doc_id: str) -> dict[str, Any]:
        """The lines and values the scan read (K27), under the same decision as the page images."""
        doc = self._load(principal, doc_id, DOCUMENTS_READ)
        on = self.flags is None or self.flags.enabled(RECOGNIZED_TEXT, taxpayer_of(doc))
        if not on or doc["status"] not in TEXT_STATUSES:
            raise not_found("text_not_found")
        try:
            stored: dict[str, Any] = json.loads(self.objects.read(doc, TEXT_PART))
        except (ObjectMissingError, DataKeyError):  # scanned before K27, or its key is gone
            raise not_found("text_not_found") from None
        return {"documentId": str(doc["id"]), **stored}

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
        self.storage.delete_prefix(self.storage.object_prefix(doc["storage_key"]))
        self.db.delete_document(doc["id"])
        log.info("document deleted", extra=ctx(documentId=str(doc["id"])))


# ------------------------------------------------------------------------- rendering helpers
def render_page_png(data: bytes, n: int) -> bytes:
    if file_kind(data) == "pdf":
        pdf = pdfium.PdfDocument(data)
        try:
            width, height = pdf[n].get_size()  # a huge page is drawn smaller (K24), not in full
            scale = render_scale(width, height, PAGE_DPI)
            return _png(pdf[n].render(scale=scale).to_pil().convert("RGB"))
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
            {"documentId": str(row["id"]), "country": settings.scan_country},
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
