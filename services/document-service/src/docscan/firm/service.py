"""Firm files use cases (AX11): list, upload ticket and complete, read, edit (move, rename),
transitions, delete to the bin, history. Ids, keys and counts only in logs."""

from __future__ import annotations

import builtins
import hashlib
import json
import logging
import uuid
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from typing import Any

from anyio import from_thread, to_thread

from docscan.bankstatement import StatementError, StatementFile
from docscan.clients.bus import Bus
from docscan.clients.storage import ObjectMissingError, Storage
from docscan.config import Settings
from docscan.firmretention import EMPTY, KIND, RetentionRules, effective
from docscan.logs import ctx
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found
from docscan.schemas.records import (
    decode_cursor,
    encode_cursor,
    history_line,
    merge_patch,
    require_unlocked,
    require_version,
)
from docscan.services.uploads import UploadInspector

from .access import READ, UPLOAD, WRITE, FileAccess, is_contact, viewer_of
from .mapper import EDITABLE, FIRM_ONLY, file_data, hold_view, lock_of, to_envelope
from .model import (
    ARCHIVED,
    ARRIVALS,
    BOOKED,
    FILES,
    PROCESSED,
    RECEIVED,
    REJECTED,
    TO_SORT,
    UPLOADING,
    Activity,
    FileQuery,
    confidential_problem,
    on_hold,
)
from .repository import FileRepository
from .sorting import SortingService
from .statement import StatementService
from .upload import creation_problem, inspect, inspect_statement, is_statement_type

log = logging.getLogger("docscan.firm.files")
RECEIVED_NAMESPACE = uuid.UUID("6f1c3c52-3f0e-4b8e-9a43-2f3d1c7a9e51")


def _uuid(value: str) -> uuid.UUID:
    try:
        return uuid.UUID(value)
    except ValueError:
        raise not_found("not_found") from None


def _target(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "client": str(row["client_id"]) if row["client_id"] else None,  # AF14a: none until filed
        "entity": str(row["entity_id"]) if row["entity_id"] else None,
    }


def _hidden_from(principal: Principal, row: dict[str, Any]) -> bool:
    """Someone else's upload still in progress; for a portal contact also a binned file, one
    neither shared nor their own and a confidential one (V23), even their own upload."""
    if row["status"] == UPLOADING and row["uploaded_by"] != principal.subject:
        return True
    return is_contact(principal) and (
        row["deleted_at"] is not None
        or bool(row.get("confidential"))
        or not (row["shared"] or row["uploaded_by"] == principal.subject)
    )


def _line_for(principal: Principal, line: dict[str, Any]) -> dict[str, Any]:
    """A history line as the caller may see it: a portal contact gets no comment and no name of a
    field only the firm sees (V23)."""
    if not is_contact(principal):
        return line
    out = {k: v for k, v in line.items() if k != "note"}
    if "changes" in out:
        out["changes"] = [c for c in out["changes"] if c not in FIRM_ONLY]
    return out


class FileService:
    def __init__(
        self,
        settings: Settings,
        files: FileRepository,
        access: FileAccess,
        storage: Storage,
        bus: Bus | None,
    ):
        self.s, self.files, self.access, self.storage, self.bus = (
            settings,
            files,
            access,
            storage,
            bus,
        )
        self.uploads = UploadInspector(settings, storage)  # the malware gate is wired in app
        self.sorting: SortingService | None = None  # AF12, flag firm.document_sorting (config)
        self.statements: StatementService | None = None  # AF41, flag firm.bank_import (config)
        self.store: Any = None  # StoreService (versions, restore, visits), set by the wiring
        self.ingest: Any = None  # IngestService (AF14a, e-mail attachments), set by the wiring
        self.retention: RetentionRules = EMPTY  # AF11: the country's rules, set by the wiring
        self.exports: Any = None  # ClientExportService (AF28), set by the wiring
        self.firm_exports: Any = None  # FirmExportService (AF27), set by the wiring
        self.entity_settings: Any = None  # EntityRetentionRepository (AF28), set by the wiring
        self.entity_retention: Any = None  # EntityRetentionService (AF28), set by the wiring
        self.bridges: Any = None  # BridgeService (AF41 phase 2), set by the wiring
        self.journal: Any = None  # JournalImportService (AF41 journal import), set by the wiring
        self.types: Any = (
            None  # FileTypes (TX21, document type and special data), set by the wiring
        )
        self.kinds: Any = None  # RecordKindService (AF52, GET /v1/record-kinds), set by the wiring

    # ---------------------------------------------------------------- reading
    def _visible(self, principal: Principal, file_id: str, action: str) -> dict[str, Any]:
        """The file if the caller may know it exists (and do ``action``); else 404 or 403."""
        firm = self.access.firm_of(principal)
        row = self.files.get(firm, _uuid(file_id))
        if row is None or _hidden_from(principal, row):
            self.access.refuse_unseen(principal, action, file_id)
        self.access.require(principal, action, _target(row))
        return row

    def retention_of(self, row: dict[str, Any], today: date | None = None) -> dict[str, Any] | None:
        """``keepUntil`` (the last day) and whether the file is still held today; None when no rule
        covers it. The entity's own period and legal hold (AF28) come before the kind's rule
        (AF11); ``verify``: the kind's rule is not yet confirmed."""
        setting = None
        if self.entity_settings is not None and row.get("entity_id") is not None:
            setting = self.entity_settings.setting(str(row["firm_id"]), row["entity_id"])
        rule = effective(self.retention, row["kind"], row["year"], setting)
        if on_hold(row):  # L1-12: no end date yet, whatever its kind's period says
            return hold_view(rule.legal_hold)
        if rule.keep_until is None and not rule.legal_hold:
            return None
        kind_rule = self.retention.rule_for(row["kind"]) if rule.source == KIND else None
        out: dict[str, Any] = {
            "keepUntil": rule.keep_until.isoformat() if rule.keep_until else None,
            "held": rule.held(today or datetime.now(UTC).date()),
            "rule": f"{self.retention.label}:{kind_rule.kind}" if kind_rule else "entity",
            "verify": bool(kind_rule and kind_rule.verify),
        }
        if rule.legal_hold:
            out["legalHold"] = True
        return out

    def visible(self, principal: Principal, file_id: str, action: str) -> dict[str, Any]:
        """``_visible`` for the document store use cases (``docscan.firm.store``)."""
        return self._visible(principal, file_id, action)

    def save(
        self, row: dict[str, Any], changes: dict[str, Any], lines: list[Activity]
    ) -> dict[str, Any]:
        return self._save(row, changes, lines)

    async def announce(self, principal: Principal, row: dict[str, Any]) -> None:
        """The search feed's upsert of a saved file (ingest, AF14a)."""
        await self._announce(principal, row)

    def announce_from_thread(
        self, principal: Principal, row: dict[str, Any], removed: bool = False
    ) -> None:
        self._announce_from_thread(principal, row, removed)

    def view(
        self,
        principal: Principal,
        row: dict[str, Any],
        is_new: bool = False,
        opened: bool = False,
    ) -> dict[str, Any]:
        """``opened``: the caller was let in to the special data (TX21); else a paper with special
        data comes marked and without what the rules read from it."""
        # what the sorting rules found is for the firm's members, not for portal contacts
        contact = is_contact(principal)
        extra: dict[str, Any] = {}
        retention = None if contact else self.retention_of(row)
        if retention is not None:
            extra["retention"] = retention
        if is_new and not contact:
            extra["isNew"] = True
        if not contact and self.types is not None and self.types.is_special(row):
            extra["special"] = True
            row = row if opened else {**row, "sort_fields": None}
        return to_envelope(row, self.access.may(principal, WRITE, _target(row)), not contact, extra)

    def get(self, principal: Principal, file_id: str, show: str | None = None) -> dict[str, Any]:
        row = self._visible(principal, file_id, READ)
        if show is not None:
            self.open_special(principal, row, show)
        return self.view(principal, row, opened=show is not None)

    def open_special(self, principal: Principal, row: dict[str, Any], show: str | None) -> None:
        """TX21: before what is in a paper with special data leaves the service."""
        if self.types is not None:
            self.types.open(principal, row, show)

    def content(
        self, principal: Principal, file_id: str, show: str | None = None
    ) -> tuple[bytes, dict[str, Any]]:
        row = self._visible(principal, file_id, READ)
        if row["status"] in (UPLOADING, REJECTED):
            raise not_found("not_found")
        self.open_special(principal, row, show)
        try:
            return self.storage.get(row["storage_key"]), row
        except ObjectMissingError:
            raise not_found("not_found") from None

    def list(self, principal: Principal, query: FileQuery, limit: int) -> dict[str, Any]:
        firm = self.access.firm_of(principal)
        self.access.require(principal, READ, {"client": query.client, "entity": query.entity})
        viewer = viewer_of(principal)
        if query.deleted and viewer.contact:
            raise ProblemError(403, "permission_missing", "Not allowed")
        if viewer.contact:
            query = replace(query, only_new=False, doc_status=None)
        elif query.only_new and not query.client:
            raise ProblemError(422, "client_required", "New since the last visit needs a client")
        rows = self.files.list(firm, query, viewer, limit + 1)
        more = len(rows) > limit
        rows = rows[:limit]
        page: dict[str, Any] = {
            "items": [self.view(principal, r, bool(r.get("is_new"))) for r in rows],
            "nextCursor": encode_cursor(rows[-1]["created_at"], str(rows[-1]["id"]))
            if more
            else None,
        }
        if query.after is None:
            page["counts"] = self.files.counts(firm, query, viewer)
            page["folders"] = [
                {"year": f["year"], "kind": f["kind"] or TO_SORT, "count": f["n"]}
                for f in self.files.folders(firm, query, viewer)
            ]
            page["periods"] = [
                {"period": p["period"], "count": p["n"]}
                for p in self.files.periods(firm, query, viewer)
            ]
            if not viewer.contact and query.client:
                page["newCount"] = self.files.new_count(firm, query, viewer)
        return page

    def history(
        self, principal: Principal, file_id: str, cursor: str | None, limit: int
    ) -> dict[str, Any]:
        row = self._visible(principal, file_id, READ)
        lines = self.files.history(row["firm_id"], row["id"], decode_cursor(cursor), limit + 1)
        more = len(lines) > limit
        lines = lines[:limit]
        return {
            "items": [_line_for(principal, history_line(r)) for r in lines],
            "nextCursor": encode_cursor(lines[-1]["at"], str(lines[-1]["id"])) if more else None,
        }

    # ---------------------------------------------------------------- upload
    def create(self, principal: Principal, body: dict[str, Any], key: uuid.UUID) -> dict[str, Any]:
        """A file waiting for its bytes and the pre-signed PUT to send them to. A retry with the
        same Idempotency-Key gives the same file (and a fresh URL while it waits)."""
        firm = self.access.firm_of(principal)
        target = {"client": body["clientId"], "entity": body.get("entityId")}
        self.access.require(principal, UPLOAD, target)
        problem = creation_problem(self.uploads, body, self._statements_on(firm))
        if problem is not None:
            raise problem
        body = self._known_type(body)
        request_hash = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()
        earlier = self.files.idempotent(firm, key)
        if earlier is not None:
            if earlier["request_hash"] != request_hash:
                raise ProblemError(
                    422, "idempotency_key_reused", "The key was used for another body"
                )
            row = self.files.get(firm, uuid.UUID(earlier["body"]))
            if row is None:
                raise not_found("not_found")
        else:
            row = self._insert(principal, firm, body)
            self.files.remember(firm, key, request_hash, str(row["id"]))
        return self._ticket(principal, row)

    def _statements_on(self, firm: str) -> bool:
        return self.statements is not None and self.statements.enabled_for(firm)

    def _insert(self, principal: Principal, firm: str, body: dict[str, Any]) -> dict[str, Any]:
        contact = is_contact(principal)
        file_id = uuid.uuid4()
        row = {
            "id": file_id,
            "client_id": body["clientId"],
            "entity_id": body.get("entityId"),
            "year": body["year"],
            "kind": body.get("kind"),
            "period": body.get("period"),
            "name": body["name"],
            "source": "portal" if contact else body.get("source") or "upload",
            "status": UPLOADING,
            "content_type": body["contentType"],
            "size": body["size"],
            "storage_key": self.storage.firm_file_key(firm, file_id),
            "shared": True if contact else bool(body.get("shared", False)),
            "note": body.get("note"),
            "doc_type": body.get("docType"),
            "request_id": body.get("requestId"),
            "request_item_id": body.get("requestItemId"),
            "uploaded_by": principal.subject,
        }
        line = Activity(principal.audit_actor, "created", to_status=UPLOADING)
        created = self.files.insert(firm, row, line)
        log.info("firm file created", extra=ctx(fileId=str(file_id)))
        return created

    def _ticket(self, principal: Principal, row: dict[str, Any]) -> dict[str, Any]:
        out = self.view(principal, row)
        if row["status"] == UPLOADING:
            expires = datetime.now(UTC) + timedelta(seconds=self.s.upload_url_ttl)
            out["upload"] = {
                "uploadUrl": self.storage.presign_put(
                    row["storage_key"], row["content_type"], row["size"]
                ),
                "method": "PUT",
                "headers": {"Content-Type": row["content_type"]},
                "expiresAt": expires.isoformat().replace("+00:00", "Z"),
            }
        return out

    async def complete(self, principal: Principal, file_id: str) -> dict[str, Any]:
        """Checks the bytes: ``to_sort`` (no kind) or ``received``; ``rejected`` (422) when they are
        not an acceptable file. A file for a request item publishes ``document.received``."""
        row = await to_thread.run_sync(self._visible, principal, file_id, UPLOAD)
        if row["status"] == REJECTED:
            raise ProblemError(422, row["failure_reason"] or "rejected", "File rejected")
        if row["status"] != UPLOADING:
            return await to_thread.run_sync(self.view, principal, row)
        if is_statement_type(row["content_type"]):
            return await self._complete_statement(principal, row)
        pages, problem = await to_thread.run_sync(inspect, self.uploads, row)
        if problem is not None:
            await to_thread.run_sync(self._reject, principal, row, problem.code)
            raise ProblemError(problem.status, problem.code, problem.message)
        await self._publish_received(principal, row)
        status = ARRIVALS.move(UPLOADING, RECEIVED if row["kind"] else TO_SORT, system=True).to
        changes: dict[str, Any] = {"status": status, "page_count": pages}
        lines = [Activity(principal.audit_actor, "transition", UPLOADING, status)]
        done = await to_thread.run_sync(self._save, row, changes, lines)
        await self._announce(principal, done)
        return await to_thread.run_sync(self.view, principal, done)

    async def _complete_statement(
        self, principal: Principal, row: dict[str, Any]
    ) -> dict[str, Any]:
        """AF41: a camt.053 or MT940 file is checked (size, malware), parsed and reconciled; a file
        that fails any step is ``rejected`` with the reason code and its bytes are deleted."""
        statements = self.statements
        if statements is None or not statements.enabled_for(str(row["firm_id"])):
            problem = ProblemError(422, "unsupported_content_type", "Only PDF, JPEG and PNG")
            await to_thread.run_sync(self._reject, principal, row, problem.code)
            raise problem
        refused = await to_thread.run_sync(inspect_statement, self.uploads, row)
        if refused is not None:
            await to_thread.run_sync(self._reject, principal, row, refused.code)
            raise ProblemError(refused.status, refused.code, refused.message)
        try:
            parsed = await to_thread.run_sync(statements.import_file, row)
        except StatementError as exc:
            await to_thread.run_sync(self._reject, principal, row, exc.code)
            await statements.announce_refused(row, exc.code, principal.audit_actor)
            raise ProblemError(422, exc.code, "The statement file was refused") from None
        await self._publish_received(principal, row)
        changes = self._statement_changes(row, parsed)
        ARRIVALS.move(UPLOADING, changes["status"], system=True)
        lines = [Activity(principal.audit_actor, "transition", UPLOADING, RECEIVED)]
        done = await to_thread.run_sync(self._save, row, changes, lines)
        await self._announce(principal, done)
        await statements.announce_imported(row, parsed, principal.audit_actor)
        return await to_thread.run_sync(self.view, principal, done)

    @staticmethod
    def _statement_changes(row: dict[str, Any], parsed: StatementFile) -> dict[str, Any]:
        changes: dict[str, Any] = {"status": RECEIVED}
        if row.get("period") is None and len(parsed.statements) == 1:
            changes["period"] = f"{parsed.statements[0].period_to:%Y-%m}"
        return changes

    def sorting_due(self, record: dict[str, Any]) -> bool:
        """AF12: whether a completed upload (the view ``complete`` answered) is to be sorted by
        the template rules: it waits in ``to_sort`` and the sorting is wired."""
        return self.sorting is not None and record["status"]["key"] == TO_SORT

    async def sort_after_upload(self, principal: Principal, file_id: str) -> None:
        """AF12: reads and sorts a file that ``complete`` left in ``to_sort``. Runs after the answer
        (a background task): the reading starts a child process and may take seconds, and the
        upload is already accepted. Whatever goes wrong here is logged (ids only) and leaves the
        file in the queue for a person; it never reaches the caller."""
        sorting = self.sorting
        if sorting is None:
            return
        try:
            row = await to_thread.run_sync(self._visible, principal, file_id, UPLOAD)
            if row["status"] != TO_SORT or row["kind"]:
                return
            arrival = await to_thread.run_sync(sorting.arrival, row)
            if arrival is None:
                return
            await to_thread.run_sync(self._save, row, arrival.changes, arrival.lines)
            await sorting.announce(arrival, principal.audit_actor)
        except Exception as exc:
            log.warning(
                "sorting after upload failed",
                extra=ctx(fileId=file_id, error=type(exc).__name__),
            )

    def _reject(self, principal: Principal, row: dict[str, Any], reason: str) -> None:
        ARRIVALS.move(UPLOADING, REJECTED, system=True)
        line = Activity(principal.audit_actor, "transition", UPLOADING, REJECTED)
        self._save(row, {"status": REJECTED, "failure_reason": reason}, [line])
        self.storage.delete_prefix(row["storage_key"].rsplit("/", 1)[0] + "/")
        log.info("firm file rejected", extra=ctx(fileId=str(row["id"]), reason=reason))

    async def _publish_received(self, principal: Principal, row: dict[str, Any]) -> None:
        if row["request_item_id"] is None or self.bus is None:
            return
        event_id = str(uuid.uuid5(RECEIVED_NAMESPACE, str(row["id"])))
        payload = {
            "eventId": event_id,
            "occurredAt": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "firmId": str(row["firm_id"]),
            "actorId": principal.audit_actor,
            "documentId": str(row["id"]),
            "requestItemId": str(row["request_item_id"]),
            "clientId": str(row["client_id"]),
        }
        try:
            await self.bus.publish(self.s.event_subject("received"), payload, msg_id=event_id)
        except Exception as exc:
            log.error("could not publish document.received", extra=ctx(fileId=str(row["id"])))
            raise ProblemError(503, "queue_unavailable", "Try again shortly") from exc

    # ---------------------------------------------------------------- search feed (AX12)
    def _search_payload(
        self, principal: Principal, row: dict[str, Any], removed: bool
    ) -> dict[str, Any]:
        """What the search may know of a file: type, id, client group, state and its name as the
        file list shows it (never the note, the storage key or the bytes' contents)."""
        payload: dict[str, Any] = {
            "eventId": str(uuid.uuid4()),
            "occurredAt": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "firmId": str(row["firm_id"]),
            # a service (AF14a) is not a person: the feed's actor is a person's id or null
            "actorId": None if principal.is_client_token else principal.audit_actor,
            "docType": "file",
            "docId": str(row["id"]),
            "clientId": str(row["client_id"]),
            "state": row["status"],
        }
        if not removed:
            payload["label"] = str(row["name"])[:200]
        return payload

    async def _announce(
        self, principal: Principal, row: dict[str, Any], removed: bool = False
    ) -> None:
        """``search.doc.upserted.v1`` / ``.removed.v1``. A derived feed, so a failed publish is
        logged (ids only) and never fails the change that was already saved."""
        if self.bus is None or row["client_id"] is None:  # no client yet: not in the search
            return
        payload = self._search_payload(principal, row, removed)
        subject = self.s.search_subject("removed" if removed else "upserted")
        try:
            await self.bus.publish(subject, payload, msg_id=payload["eventId"])
        except Exception:
            log.error("could not publish the search feed", extra=ctx(fileId=str(row["id"])))

    def _announce_from_thread(
        self, principal: Principal, row: dict[str, Any], removed: bool = False
    ) -> None:
        """For the synchronous use cases, which run in a worker thread of the event loop."""
        try:
            from_thread.run(self._announce, principal, row, removed)
        except RuntimeError:  # not in a worker thread (a direct call): nothing to publish to
            log.warning("search feed skipped", extra=ctx(fileId=str(row["id"])))

    def _save(
        self, row: dict[str, Any], changes: dict[str, Any], lines: builtins.list[Activity]
    ) -> dict[str, Any]:
        saved = self.files.update(str(row["firm_id"]), row["id"], row["version"], changes, lines)
        if saved is None:
            current = self.files.get(str(row["firm_id"]), row["id"])
            version = current["version"] if current else row["version"]
            raise ProblemError(
                409, "record_changed", "The record changed", extra={"currentVersion": version}
            )
        return saved

    # ---------------------------------------------------------------- changes
    def edit(
        self, principal: Principal, file_id: str, if_match: str | None, patch: dict[str, Any]
    ) -> dict[str, Any]:
        """Move (client, entity, year, kind, period) or rename; other properties are ignored."""
        row = self._changeable(principal, file_id, if_match)
        current = {name: row[column] for name, column in EDITABLE.items()}
        current = {
            k: str(v) if k.endswith("Id") and v is not None else v for k, v in current.items()
        }
        patch = self._known_type(patch)
        wanted, changed = merge_patch(current, {k: v for k, v in patch.items() if k in EDITABLE})
        for required in ("clientId", "year", "name", "docStatus"):
            # an e-mail file has no client yet (AF14a): only taking one away is refused
            if wanted.get(required) is None and (required in changed or required != "clientId"):
                raise ProblemError(422, "field_required", f"{required} cannot be removed")
        if not changed:
            return self.view(principal, row)
        if "shared" in changed and wanted.get("shared") and row.get("confidential"):
            raise confidential_problem()
        if wanted.get("entityId") and not wanted.get("clientId"):
            raise ProblemError(422, "client_required", "An entity needs its client")
        if {"clientId", "entityId"} & set(changed):
            self.access.require(
                principal, WRITE, {"client": wanted["clientId"], "entity": wanted.get("entityId")}
            )
        self.types.may_unmark(principal, row, wanted.get("docType"))
        changes = {EDITABLE[name]: wanted.get(name) for name in changed}
        if "doc_status" in changes:
            changes["archived_at"] = (
                datetime.now(UTC) if changes["doc_status"] == ARCHIVED else None
            )
        lines = [Activity(principal.audit_actor, "edited", changes=tuple(changed))]
        if row["status"] == TO_SORT and wanted.get("kind"):
            changes["status"] = FILES.move(TO_SORT, RECEIVED).to  # choosing a kind sorts it
            lines.append(Activity(principal.audit_actor, "transition", TO_SORT, RECEIVED))
        saved = self._save(row, changes, lines)
        if {"name", "status", "client_id"} & set(changes):
            self._announce_from_thread(principal, saved)
        return self.view(principal, saved)

    def _known_type(self, body: dict[str, Any]) -> dict[str, Any]:
        """The body with the registry's own key of its document type (TX21), if it names one."""
        if body.get("docType") is None:
            return body
        return {**body, "docType": self.types.canonical(body["docType"])}

    def _changeable(
        self, principal: Principal, file_id: str, if_match: str | None
    ) -> dict[str, Any]:
        row = self._visible(principal, file_id, WRITE)
        if row["deleted_at"] is not None or row["status"] in (UPLOADING, REJECTED):
            raise ProblemError(409, "transition_not_allowed", "The file cannot change now")
        require_version(if_match, row["version"])
        require_unlocked(lock_of(row))
        return row

    def transition(
        self,
        principal: Principal,
        file_id: str,
        if_match: str | None,
        request: dict[str, Any],
    ) -> dict[str, Any]:
        row = self._visible(principal, file_id, WRITE)
        if row["deleted_at"] is not None:
            raise ProblemError(409, "transition_not_allowed", "The file is in the bin")
        require_version(if_match, row["version"])
        to = request["to"]
        FILES.move(row["status"], to)
        if to == RECEIVED and not row["kind"]:
            raise ProblemError(422, "kind_required", "Choose the kind of the file first")
        changes: dict[str, Any] = {"status": to}
        if to in ("reviewed", BOOKED) and row["doc_status"] == "new":
            changes["doc_status"] = PROCESSED
        if to == BOOKED:
            changes["locked_at"] = datetime.now(UTC)
        elif row["status"] == BOOKED:
            changes["locked_at"] = None
        comment = (request.get("input") or {}).get("comment")
        note = str(comment)[:500] if comment else None
        line = Activity(principal.audit_actor, "transition", row["status"], to, note=note)
        saved = self._save(row, changes, [line])
        self._announce_from_thread(principal, saved)
        return self.view(principal, saved)

    def delete(self, principal: Principal, file_id: str, if_match: str | None) -> None:
        """To the bin (``deletedAt``); a booked file is locked (409 ``record_locked``)."""
        row = self._visible(principal, file_id, WRITE)
        if row["deleted_at"] is not None:
            raise not_found("not_found")
        require_version(if_match, row["version"])
        require_unlocked(lock_of(row))
        line = Activity(principal.audit_actor, "deleted")
        binned = self._save(row, {"deleted_at": datetime.now(UTC)}, [line])
        self._announce_from_thread(principal, binned, removed=True)
        log.info("firm file binned", extra=ctx(fileId=str(row["id"])))


__all__ = ["FileService", "file_data"]
