"""Scan worker: ``python -m docscan.worker``.

Durable JetStream consumers:
  * ``document.scan.requested.<CC>`` (CY14: ``CC`` is ``SCAN_COUNTRY``, durable
    ``document-scan-<CC>``) - fetch the original, run the pipeline, store the result, publish
    ``document.extracted`` / ``document.failed``, ack after the commit. Every replica of a
    country's worker binds the same durable pull consumer, which is JetStream's queue group: each
    job goes to one replica. A BG worker also drains the old ``document.scan`` (durable
    ``document-scan``) for one release; see ``Settings.legacy_scan_subject``.
  * ``user.deleted``   - delete every document of that user (originals, page images, rows), then
    publish ``user.erasure_completed`` and ack; a failure naks and the whole step repeats.
  * ``case.deleted`` (V33) - delete the documents of that case (docscan.events.casedeleted).
  * ``case.health_data_erased`` - delete the papers of that case that prove a disability, after a
    withdrawn consent (docscan.events.healtherased).
  * firm access (AX11) - ``identity.member.*`` and ``practice.*`` events feed the access projection
    of firm files (docscan.firm.consumer).
  * ``compliance.aml.evidence_released.v1`` (L1-12) - end the hold on firm files and delete those
    whose retention ended (docscan.firm.evidence_consumer).
  * ``compliance.aml.evidence_checked.v1`` (V43) - confirm or end the hold of a provisional mark.
  * ``identity.firm.erasure_requested.v1``, ``identity.firm.deleted.v1``,
    ``identity.firm.client_deleted.v1`` (V48) - answer, record and carry out the deletion of a firm
    or a client group (docscan.firm.scope_erasure).
plus a periodic cleanup of ``awaiting_upload`` rows older than one hour.

Every scan runs in a child process with a time and a memory limit (pipeline.sandbox, K24). A file
that makes the child hang or die is tried once more in a fresh child, and on the second stop ends
``rejected`` (``unreadable_file``); a failure of the host (no child, no engine, no database) is
retried as any other. A heartbeat keeps the job and the document alive during a long scan.

Idempotent on (documentId, template set version): a redelivered job whose document is already
final for the current template set does not scan again, it only re-publishes the outcome with the
same de-duplication id (so subscribers see it once).
"""

from __future__ import annotations

import asyncio
import functools
import json
import logging
import signal
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

from anyio import to_thread
from nats.aio.msg import Msg
from nats.errors import TimeoutError as NatsTimeout

from docscan.clients.bus import Bus
from docscan.clients.storage import ObjectMissingError, Storage
from docscan.config import Settings
from docscan.doctypes import load_registry
from docscan.errortracking import (
    ErrorContext,
    ErrorTrackingSettings,
    build_reporter,
    install,
    report_error,
)
from docscan.events.casedeleted import CaseDeletedConsumer
from docscan.events.flag_refresh import FlagRefresher, build_flag_refresher
from docscan.events.healtherased import HealthDataErasedConsumer
from docscan.events.metrics import record_stop, serve_metrics
from docscan.events.scan_types import types_to_skip
from docscan.firm.config import (
    build_access_follower,
    build_bin_purge,
    build_evidence_service,
    build_export_builder,
    build_firm_export_builder,
    build_journal_sweep,
    build_scope_erasure,
)
from docscan.firm.consumer import AccessConsumer
from docscan.firm.evidence_consumer import EvidenceCheckedConsumer, EvidenceReleasedConsumer
from docscan.firm.model import KINDS
from docscan.firm.scope_erasure_consumer import ScopeErasureConsumer
from docscan.flags import (
    BARCODES,
    ERROR_REPORTING,
    RECOGNIZED_TEXT,
    FlagClient,
    FlagStore,
)
from docscan.logs import configure as configure_logging
from docscan.logs import ctx
from docscan.pipeline import ocr
from docscan.pipeline.engine import ScanError, ScanResult, scan_upload
from docscan.pipeline.pagepng import array_to_png
from docscan.pipeline.sandbox import ScanKilled, ScanSandbox
from docscan.repositories.db import FINAL_STATUSES, Database, one
from docscan.schemas.events import decode
from docscan.services.datakeys import (
    TEXT_PART,
    DataKeyError,
    SealedObjects,
    build_taxpayer_keys,
)
from docscan.services.documents import (
    requeue_if_stuck,
    taxpayer_of,
    template_set_version,
)
from docscan.services.retention import (
    cleanup_export_copies,
    cleanup_stale_uploads,
    delete_user_documents,
)

log = logging.getLogger("docscan.worker")

STATUS_FROM_SCAN = {
    "ok": "done",
    "needs_review": "needs_review",
    "unknown": "unknown",
    "rejected": "rejected",
}
EVENT_FIELD_KEYS = ("key", "type", "value", "confidence", "page", "bbox", "checks")
ERASURE_SERVICE = "document-service"
FAIL_REASON = {"unknown": "unknown_document", "rejected": "rejected_by_checks"}
LEGACY_COUNTRY = "BG"  # the country of every job on the pre-CY14 subject
UNREADABLE_FILE = "unreadable_file"  # problem code of the document contract (ProblemCode)
# document.failed carries its own reasons (asyncapi): the stored code, as the event names it
EVENT_REASON = {UNREADABLE_FILE: "unreadable"}


def _job(name: str, **extra: int) -> ErrorContext:
    """OP01: the context of an unexpected job failure: the job's name and counts, nothing else."""
    return ErrorContext(kind="job", job=name, extra=dict(extra))


class Worker:
    def __init__(
        self,
        settings: Settings,
        db: Database,
        storage: Storage,
        bus: Bus,
        scan_fn: Callable[..., ScanResult] = scan_upload,
        backoff_base: float = 2.0,
        sandbox: ScanSandbox | None = None,
        flags: FlagClient | None = None,
    ):
        self.s, self.db, self.storage, self.bus = settings, db, storage, bus
        self.flag_refresher: FlagRefresher | None = None  # admin-service's flag snapshot
        if flags is None:
            store = FlagStore()
            store.enable(settings.flags_enabled_keys)
            flags = store
            self.flag_refresher = build_flag_refresher(settings, store)
        self.flags = flags
        self.types = load_registry(settings.scan_country, KINDS)  # checked at start
        # AC09: originals and page images through the taxpayer's data key
        self.keys = build_taxpayer_keys(settings, db)
        self.objects = SealedObjects(storage, self.keys)
        self.sandbox = sandbox
        self.scan_fn = sandbox.scan if sandbox is not None else scan_fn
        self.backoff_base = backoff_base
        self._scan_sub: Any = None
        self._legacy_sub: Any = None
        self._user_sub: Any = None
        self._stop = asyncio.Event()

    # ------------------------------------------------------------------ consumers
    async def setup(self) -> None:
        self._scan_sub = await self.bus.pull_consumer(
            self.s.stream,
            self.s.scan_subject,
            self.scan_durable,
            ack_wait=300,
            max_deliver=self.s.max_deliveries + 2,
        )
        if self.s.scan_legacy_subject and self.s.scan_country == LEGACY_COUNTRY:
            # CY14, removal: jobs queued on the country-less subject before the upgrade (all BG)
            self._legacy_sub = await self.bus.pull_consumer(
                self.s.stream,
                self.s.legacy_scan_subject,
                f"{self.s.consumer_prefix}-scan",
                ack_wait=300,
                max_deliver=self.s.max_deliveries + 2,
            )
        await self.bus.ensure_stream(
            self.s.identity_stream,
            self.s.identity_stream_subjects.split(","),
            max_age=7 * 24 * 3600,
        )
        self._user_sub = await self.bus.pull_consumer(
            self.s.identity_stream,
            self.s.user_deleted_subject,
            f"{self.s.consumer_prefix}-user-deleted",
        )

    @property
    def scan_durable(self) -> str:
        return f"{self.s.consumer_prefix}-scan-{self.s.scan_country}"

    async def poll_scan(self, timeout: float = 1.0, batch: int = 1) -> int:
        done = await self._poll(self._scan_sub, self.handle_scan, timeout, batch)
        if done == 0 and self._legacy_sub is not None:
            done = await self._poll(self._legacy_sub, self.handle_scan, 0.2, batch)
        return done

    async def scan_pending(self) -> int:
        """Jobs of this country not yet done: not delivered plus delivered and not acknowledged
        (the figure KEDA scales on, see ``docscan.events.metrics``)."""
        info = await self.bus.consumer_info(self.s.stream, self.scan_durable)
        pending, in_flight = info.num_pending, info.num_ack_pending
        if pending is None or in_flight is None:
            raise TypeError  # as int(None) did: the server always sends both counters
        return int(pending) + int(in_flight)

    async def poll_user_deleted(self, timeout: float = 1.0, batch: int = 10) -> int:
        return await self._poll(self._user_sub, self.handle_user_deleted, timeout, batch)

    @staticmethod
    async def _poll(
        sub: Any, handler: Callable[[Msg], Awaitable[None]], timeout: float, batch: int
    ) -> int:
        try:
            msgs = await sub.fetch(batch, timeout=timeout)
        except (NatsTimeout, TimeoutError):
            return 0
        for m in msgs:
            await handler(m)
        return len(msgs)

    async def run(self) -> None:
        await self.setup()
        log.info("worker started")
        if missing := ocr.missing_languages():
            log.error("language data missing: every photo will fail", extra=ctx(missing=missing))
        if self.flag_refresher is not None:
            self.flag_refresher.start()
        cleaner = asyncio.create_task(self._cleanup_loop())
        users = asyncio.create_task(self._loop(self.poll_user_deleted))
        sweeper = asyncio.create_task(self._sweep_loop())
        binner = asyncio.create_task(self._bin_loop())
        exporter = asyncio.create_task(self._export_loop())
        metrics = asyncio.create_task(serve_metrics(self.s, self.scan_pending, self._stop))
        access = AccessConsumer(self.s, self.bus, build_access_follower(self.s, self.db))
        await access.setup()
        cases = CaseDeletedConsumer(self.s, self.bus, self.db, self.storage)  # V33
        await cases.setup()
        case_deleted = asyncio.create_task(self._loop(cases.poll))
        health = HealthDataErasedConsumer(self.s, self.bus, self.db, self.storage)
        await health.setup()
        health_erased = asyncio.create_task(self._loop(health.poll))
        firm_access = asyncio.create_task(self._loop(access.poll))
        evidence = build_evidence_service(self.s, self.db, self.storage, self.bus)
        releases = EvidenceReleasedConsumer(self.s, self.bus, evidence)
        await releases.setup()
        released = asyncio.create_task(self._loop(releases.poll))
        checks = EvidenceCheckedConsumer(self.s, self.bus, evidence)
        await checks.setup()
        checked = asyncio.create_task(self._loop(checks.poll))
        deletions = ScopeErasureConsumer(  # V48
            self.s, self.bus, build_scope_erasure(self.s, self.db, self.storage, self.bus)
        )
        await deletions.setup()
        firm_deletions = asyncio.create_task(self._loop(deletions.poll))
        deleting = asyncio.create_task(self._deletion_loop(deletions))
        try:
            await self._loop(self.poll_scan)
        finally:
            firm_access.cancel()
            released.cancel()
            checked.cancel()
            firm_deletions.cancel()
            deleting.cancel()
            case_deleted.cancel()
            health_erased.cancel()
            sweeper.cancel()
            binner.cancel()
            exporter.cancel()
            metrics.cancel()
            cleaner.cancel()
            users.cancel()
            await self.close()

    async def close(self) -> None:
        """Stop the scan child (and what it started). Safe to call twice."""
        if self.flag_refresher is not None:
            await self.flag_refresher.stop()
        if self.sandbox is not None:
            await to_thread.run_sync(self.sandbox.close)

    async def _loop(self, poll: Callable[..., Awaitable[int]]) -> None:
        while not self._stop.is_set():
            try:
                await poll(timeout=2.0)
            except Exception as exc:
                log.error("poll failed", extra=ctx(error=type(exc).__name__))
                report_error(exc, _job("poll"))
                await asyncio.sleep(2)

    async def _cleanup_loop(self) -> None:
        while not self._stop.is_set():
            try:
                n = await to_thread.run_sync(
                    cleanup_stale_uploads, self.db, self.storage, self.s.stale_upload_seconds
                )
                if n:
                    log.info("stale uploads removed", extra=ctx(count=n))
                await to_thread.run_sync(
                    cleanup_export_copies, self.storage, 2 * self.s.export_url_ttl
                )
                await self.expire_journal_previews()
            except Exception as exc:
                log.error("cleanup failed", extra=ctx(error=type(exc).__name__))
                report_error(exc, _job("cleanup"))
            await asyncio.sleep(600)

    async def expire_journal_previews(self) -> int:
        """AF41: deletes the journal import previews nobody confirmed in time (every firm)."""
        sweep = build_journal_sweep(self.s, self.db, self.flags)
        return await to_thread.run_sync(sweep.expire_previews)

    async def purge_bin(self) -> int:
        """AF11: one pass of the bin purge (flag firm.bin_purge, per firm); returns the number of
        files deleted or archived."""
        purge = build_bin_purge(self.s, self.db, self.storage, self.flags, self.bus)
        result, events = await to_thread.run_sync(purge.sweep)
        await purge.publish(events)
        return result.deleted + result.archived

    async def delete_released(self) -> int:
        """L1-12: released files another rule kept, or whose objects could not be deleted before;
        no flag. Returns the number deleted."""
        evidence = build_evidence_service(self.s, self.db, self.storage, self.bus)
        outcome = await to_thread.run_sync(evidence.sweep)
        await evidence.publish(outcome.gone)
        return len(outcome.gone)

    async def ask_about_marks(self) -> int:
        """V43: asks compliance-service about provisional marks; returns the questions sent."""
        evidence = build_evidence_service(self.s, self.db, self.storage, self.bus)
        questions = await to_thread.run_sync(evidence.questions)
        await evidence.ask(questions)
        return len(questions)

    async def _deletion_loop(self, deletions: ScopeErasureConsumer) -> None:
        """V48: deletes what identity-service announced."""
        while not self._stop.is_set():
            try:
                await deletions.run_due()
            except Exception as exc:
                log.warning("firm deletion failed", extra=ctx(error=type(exc).__name__))
                report_error(exc, _job("firm_erasure"))
            await asyncio.sleep(30)

    async def _bin_loop(self) -> None:
        await asyncio.sleep(60)  # not while the worker is still starting
        while not self._stop.is_set():
            try:
                await self.purge_bin()
            except Exception as exc:
                log.error("bin purge failed", extra=ctx(error=type(exc).__name__))
                report_error(exc, _job("bin_purge"))
            try:
                await self.delete_released()
                await self.ask_about_marks()
            except Exception as exc:
                log.warning("release sweep failed", extra=ctx(error=type(exc).__name__))
                report_error(exc, _job("file_release"))
            await asyncio.sleep(self.s.bin_purge_interval_seconds)

    async def sweep_exports(self) -> int:
        """AF28: one pass over the clients' exports (build, expire, give up), then AF27: over the
        firm-wide exports (run, expire); returns how many changed. Runs whatever the flag says now:
        an export asked for is still built and expired."""
        builder = build_export_builder(self.s, self.db, self.storage)
        result = await to_thread.run_sync(builder.sweep)
        firm = build_firm_export_builder(self.s, self.db, self.storage)
        whole = await to_thread.run_sync(firm.sweep)
        return sum((result.built, result.failed, result.expired, whole.built, whole.failed,
                    whole.expired))  # fmt: skip

    async def _export_loop(self) -> None:
        while not self._stop.is_set():
            try:
                await self.sweep_exports()
            except Exception as exc:
                log.error("client export sweep failed", extra=ctx(error=type(exc).__name__))
                report_error(exc, _job("client_export"))
            await asyncio.sleep(self.s.client_export_interval_seconds)

    async def sweep_stuck(self) -> int:
        """Re-queue (or, after the last attempt, fail) documents stuck in queued/reading."""
        ids = await to_thread.run_sync(self.db.stuck_ids, self.s.stuck_after_seconds)
        n = 0
        for doc_id in ids:
            try:
                if await requeue_if_stuck(self.s, self.db, self.bus, doc_id) != "fresh":
                    n += 1
            except Exception as exc:
                log.error(
                    "sweep failed", extra=ctx(documentId=str(doc_id), error=type(exc).__name__)
                )
                report_error(exc, _job("sweep"))
        return n

    async def _sweep_loop(self) -> None:
        while not self._stop.is_set():
            try:
                await self.sweep_stuck()
            except Exception as exc:
                log.error("sweep failed", extra=ctx(error=type(exc).__name__))
                report_error(exc, _job("sweep"))
            await asyncio.sleep(self.s.sweep_interval_seconds)

    def stop(self) -> None:
        self._stop.set()

    # ------------------------------------------------------------------ scan job
    async def handle_scan(self, msg: Any) -> None:
        deliveries = msg.metadata.num_delivered
        doc_id = None
        try:
            doc_id = str(decode(getattr(msg, "subject", ""), msg.data)["documentId"])
            beat = asyncio.create_task(self._keep_alive(msg, doc_id))
            try:
                await self.process(doc_id, deliveries)
            finally:
                beat.cancel()
            await msg.ack()
        except (ValueError, KeyError, TypeError):  # poison message: not retryable
            log.error("malformed scan job", extra=ctx(deliveries=deliveries))
            await msg.term()
        except Exception as exc:
            log.error(
                "scan failed",
                extra=ctx(documentId=doc_id, deliveries=deliveries, error=type(exc).__name__),
            )
            report_error(exc, _job("scan", deliveries=deliveries))
            if deliveries >= self.s.max_deliveries:
                await self._give_up(doc_id)
                await msg.term()
            else:
                await msg.nak(delay=min(self.backoff_base * 2 ** (deliveries - 1), 60))

    async def _keep_alive(self, msg: Any, doc_id: str) -> None:
        """While a scan runs (a 30-page scan on one CPU takes minutes): tell the queue the job is
        alive (its ack wait starts again) and the sweeper too (the document's ``updated_at``). A
        worker that dies stops this, and both then notice after their own waits."""
        while True:
            await asyncio.sleep(self.s.scan_heartbeat_seconds)
            try:
                await msg.in_progress()
                await to_thread.run_sync(self.db.touch, doc_id)
            except Exception as exc:
                log.warning("heartbeat failed", extra=ctx(error=type(exc).__name__))

    async def process(self, doc_id: str, deliveries: int = 1) -> str:
        """Returns the outcome: skipped | redelivered | scanned | failed | rejected. ``deliveries``
        is the job's delivery number (1 for the first)."""
        tsv = template_set_version()
        doc = await to_thread.run_sync(self.db.get_document, doc_id)
        # "uploaded" is NOT skipped: complete() publishes the job first and marks the document
        # "queued" right after, so a fast worker can see "uploaded". The job's existence proves the
        # upload was accepted; the later "queued" transition is a compare-and-set and then no-ops.
        if doc is None or doc["status"] in {"awaiting_upload", "rejected"}:
            log.info("scan job for a missing or unqueued document", extra=ctx(documentId=doc_id))
            return "skipped"
        if doc["status"] in FINAL_STATUSES and doc["template_set_version"] == tsv:
            await self._republish(doc)
            return "redelivered"
        await to_thread.run_sync(self.db.transition, doc["id"], "reading")
        try:
            data = await to_thread.run_sync(self.objects.read, doc)
        except (ObjectMissingError, DataKeyError):
            await self._fail(doc, "object_missing", tsv)
            return "failed"
        t0 = asyncio.get_running_loop().time()
        try:
            job = functools.partial(self.scan_fn, data, "", **self._scan_options(doc))
            result: ScanResult = await to_thread.run_sync(job)
        except ScanError:
            await self._fail(doc, "unreadable", tsv)
            return "failed"
        except ScanKilled as exc:
            record_stop(exc.reason)
            if deliveries < self.s.scan_kill_deliveries:
                # the first stop may be the host (memory pressure, a node under load), not the
                # file: try once more in a fresh child, after the usual back-off
                log.warning(
                    "scan stopped, tried again",
                    extra=ctx(documentId=doc_id, cause=exc.reason, deliveries=deliveries),
                )
                raise
            await self._reject_unscannable(doc, exc, tsv)
            return "rejected"
        except ocr.OcrError:
            raise  # engine problem on this host: retry, perhaps elsewhere
        elapsed = asyncio.get_running_loop().time() - t0
        if result.source == "ocr":
            await to_thread.run_sync(self._store_pages, doc, result)
        await to_thread.run_sync(self._store_text, doc, result)
        status = STATUS_FROM_SCAN[result.status]
        payload = result.to_dict()
        await to_thread.run_sync(
            lambda: self.db.save_result(
                doc["id"],
                status=status,
                doc_type=result.doc_type,
                template_set_version=tsv,
                result=payload,
                failure_reason=FAIL_REASON.get(result.status),
            )
        )
        log.info(
            "scanned",
            extra=ctx(
                documentId=doc_id,
                status=status,
                docType=result.doc_type,
                source=result.source,
                fieldKeys=[f["key"] for f in payload["fields"]],
                confidences={f["key"]: round(f["confidence"], 2) for f in payload["fields"]},
                seconds=round(elapsed, 2),
            ),
        )
        await self._publish_outcome(
            one(await to_thread.run_sync(self.db.get_document, doc["id"])), payload
        )
        return "scanned"

    def _scan_options(self, doc: dict[str, Any]) -> dict[str, Any]:
        # the templates are those of the case's tax year (CY13: validYears in the packs)
        options: dict[str, Any] = {"tax_year": doc["tax_year"]}
        if self.flags.enabled(BARCODES, str(doc["id"])):  # K09: off, the step never runs
            options["barcodes_enabled"] = True
        skip = types_to_skip(self.types, self.flags, taxpayer_of(doc))
        if skip:
            options["skip_types"] = skip
        return options

    def _store_pages(self, doc: dict[str, Any], result: ScanResult) -> None:
        pngs = result.page_pngs or [array_to_png(p) for p in result.prepared_pages]
        for i, png in enumerate(pngs):
            self.objects.write(doc, f"page/{i}", png, "image/png")

    def _store_text(self, doc: dict[str, Any], result: ScanResult) -> None:
        """Sealed with the taxpayer's key like the pages, and deleted with them."""
        if result.text is not None and self.flags.enabled(RECOGNIZED_TEXT, taxpayer_of(doc)):
            body = json.dumps(result.text, ensure_ascii=False, separators=(",", ":")).encode()
            self.objects.write(doc, TEXT_PART, body, "application/json")

    # ------------------------------------------------------------------ outcomes
    async def _fail(self, doc: dict[str, Any], reason: str, tsv: str) -> None:
        await to_thread.run_sync(
            lambda: self.db.save_result(
                doc["id"],
                status="failed",
                doc_type=None,
                template_set_version=tsv,
                result={"reason": reason},
                failure_reason=reason,
            )
        )
        stored = one(await to_thread.run_sync(self.db.get_document, doc["id"]))
        await self._publish_outcome(stored, None)

    async def _reject_unscannable(self, doc: dict[str, Any], exc: ScanKilled, tsv: str) -> None:
        """The scan child hung or died on this file: rejected (the contract's ``unreadable_file``),
        the object removed as at ``complete``, no further try. Ids and the cause only in the log."""
        log.error(
            "scan stopped, document rejected",
            extra=ctx(documentId=str(doc["id"]), cause=exc.reason, exitCode=exc.exit_code),
        )
        await to_thread.run_sync(
            lambda: self.db.save_result(
                doc["id"],
                status="rejected",
                doc_type=None,
                template_set_version=tsv,
                result={"reason": UNREADABLE_FILE},
                failure_reason=UNREADABLE_FILE,
            )
        )
        prefix = self.storage.object_prefix(doc["storage_key"])
        try:
            await to_thread.run_sync(self.storage.delete_prefix, prefix)
        except Exception as err:  # the retention cleanup removes what is left
            log.error("object not removed", extra=ctx(error=type(err).__name__))
        stored = one(await to_thread.run_sync(self.db.get_document, doc["id"]))
        await self._publish_outcome(stored, None)

    async def _give_up(self, doc_id: str | None) -> None:
        if doc_id is None:
            return
        doc = await to_thread.run_sync(self.db.get_document, doc_id)
        if doc is not None and doc["status"] not in FINAL_STATUSES:
            await self._fail(doc, "processing_error", template_set_version())

    def _base_event(self, doc: dict[str, Any]) -> dict[str, Any]:
        return {
            "documentId": str(doc["id"]),
            "ownerId": doc["owner_id"],
            "caseId": doc["case_id"],
            "taxYear": doc["tax_year"],
            "actorId": doc["actor_id"],
            "templateSetVersion": doc["template_set_version"],
        }

    async def _publish_outcome(self, doc: dict[str, Any], result: dict[str, Any] | None) -> None:
        tsv = doc["template_set_version"]
        base = self._base_event(doc)
        if doc["status"] in {"done", "needs_review"}:
            if result is None:
                ext = await to_thread.run_sync(self.db.get_extraction, doc["id"])
                result = ext["result_json"] if ext else {}
            event = {
                **base,
                "status": doc["status"],
                "docType": result.get("doc_type"),
                "layout": result.get("layout"),
                "templateVersion": result.get("template_version"),
                "pageCount": result.get("page_count"),
                "missingRequired": result.get("missing_required", []),
                # key, value, confidence, page, bbox, checks. No raw text, no page text.
                "fields": [
                    {k: f.get(k) for k in EVENT_FIELD_KEYS} for f in result.get("fields", [])
                ],
            }
            await self.bus.publish(
                self.s.event_subject("extracted"), event, msg_id=f"extracted:{doc['id']}:{tsv}"
            )
        else:
            reason = EVENT_REASON.get(doc["failure_reason"], doc["failure_reason"] or "failed")
            await self.bus.publish(
                self.s.event_subject("failed"),
                {**base, "status": doc["status"], "reason": reason},
                msg_id=f"failed:{doc['id']}:{tsv}",
            )

    async def _republish(self, doc: dict[str, Any]) -> None:
        await self._publish_outcome(doc, None)

    # ------------------------------------------------------------------ retention
    async def handle_user_deleted(self, msg: Any) -> None:
        try:
            body = decode(getattr(msg, "subject", ""), msg.data)
            user_id = next(
                body[k]
                for k in ("userId", "user_id", "subject", "sub")
                if isinstance(body.get(k), str)
            )
        except (ValueError, StopIteration, AttributeError, TypeError):
            log.error("malformed user.deleted event")
            await msg.term()
            return
        try:
            n = await to_thread.run_sync(delete_user_documents, self.db, self.storage, user_id)
            # AC09: the taxpayer's data key goes too (crypto-shred: any copy left is unreadable)
            await to_thread.run_sync(self.keys.shred, user_id, "user_deleted")
        except Exception as exc:
            log.error("user deletion failed", extra=ctx(error=type(exc).__name__))
            report_error(exc, _job("user_deleted"))
            await msg.nak(delay=5)
            return
        log.info("documents of deleted user removed", extra=ctx(count=n))
        try:
            await self._confirm_erasure(user_id)
        except Exception as exc:
            # the deletion is repeatable: the redelivery deletes nothing more and confirms again
            log.error("erasure confirmation not published", extra=ctx(error=type(exc).__name__))
            report_error(exc, _job("user_deleted"))
            await msg.nak(delay=5)
            return
        await msg.ack()

    async def _confirm_erasure(self, user_id: str) -> None:
        """Publish ``user.erasure_completed``. The de-duplication id is the same for every repeat,
        so a redelivery within the stream's window is dropped; identity-service records a
        confirmation once."""
        event = {
            "eventId": str(uuid.uuid4()),
            "occurredAt": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "userId": user_id,
            "service": ERASURE_SERVICE,
        }
        await self.bus.publish(
            self.s.erasure_completed_subject,
            event,
            msg_id=f"erasure:{ERASURE_SERVICE}:{user_id}",
        )


def build_sandbox(settings: Settings) -> ScanSandbox | None:
    if settings.scan_isolation == "inline":
        log.warning("scans run inside the worker: no time or memory limit")
        return None
    return ScanSandbox(
        timeout=settings.scan_timeout_seconds,
        memory_limit_mb=settings.scan_memory_limit_mb,
        max_scans=settings.scan_child_max_scans,
    )


async def amain() -> None:
    settings = Settings()
    configure_logging(settings.log_level)
    db = Database(settings.database_url, settings.db_schema, settings.db_pool_max)
    await to_thread.run_sync(db.open)
    bus = Bus(settings)
    await bus.connect()
    sandbox = build_sandbox(settings)
    if sandbox is not None:
        await to_thread.run_sync(sandbox.start)  # imports and templates load now, not later
    worker = Worker(settings, db, Storage(settings), bus, sandbox=sandbox)
    install(  # OP01: no DSN, no reporter; the flag is read at every report
        build_reporter(
            ErrorTrackingSettings.from_env(), lambda: worker.flags.enabled(ERROR_REPORTING, None)
        )
    )
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, worker.stop)
        except NotImplementedError:  # Windows
            signal.signal(sig, lambda *_: worker.stop())
    try:
        await worker.run()
    finally:
        await worker.close()
        await bus.close()
        db.close()


def main() -> None:
    asyncio.run(amain())


if __name__ == "__main__":
    main()
