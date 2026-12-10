"""Scan worker: ``python -m docscan.worker``.

Durable JetStream consumers:
  * ``document.scan``  - fetch the original, run the pipeline, store the result, publish
    ``document.extracted`` / ``document.failed``, ack after the commit.
  * ``user.deleted``   - delete every document of that user (originals, page images, rows), then
    publish ``user.erasure_completed`` and ack; a failure naks and the whole step repeats.
  * firm access (AX11) - ``identity.member.*`` and ``practice.*`` events feed the access projection
    of firm files (docscan.firm.consumer).
plus a periodic cleanup of ``awaiting_upload`` rows older than one hour.

Idempotent on (documentId, template set version): a redelivered job whose document is already
final for the current template set does not scan again, it only re-publishes the outcome with the
same de-duplication id (so subscribers see it once).
"""

from __future__ import annotations

import asyncio
import logging
import signal
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from anyio import to_thread
from nats.errors import TimeoutError as NatsTimeout

from docscan import ocr
from docscan.events import decode
from docscan.firm.config import build_access_follower
from docscan.firm.consumer import AccessConsumer
from docscan.pipeline import ScanError, ScanResult, scan

from .api.bus import Bus
from .api.config import Settings
from .api.db import FINAL_STATUSES, Database
from .api.logs import configure as configure_logging
from .api.logs import ctx
from .api.service import array_to_png, requeue_if_stuck, template_set_version
from .api.storage import ObjectMissingError, Storage
from .retention import cleanup_stale_uploads, delete_user_documents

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


class Worker:
    def __init__(
        self,
        settings: Settings,
        db: Database,
        storage: Storage,
        bus: Bus,
        scan_fn: Callable[..., ScanResult] = scan,
        backoff_base: float = 2.0,
    ):
        self.s, self.db, self.storage, self.bus = settings, db, storage, bus
        self.scan_fn = scan_fn
        self.backoff_base = backoff_base
        self._scan_sub: Any = None
        self._user_sub: Any = None
        self._stop = asyncio.Event()

    # ------------------------------------------------------------------ consumers
    async def setup(self) -> None:
        self._scan_sub = await self.bus.pull_consumer(
            self.s.stream,
            self.s.scan_subject,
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

    async def poll_scan(self, timeout: float = 1.0, batch: int = 1) -> int:
        return await self._poll(self._scan_sub, self.handle_scan, timeout, batch)

    async def poll_user_deleted(self, timeout: float = 1.0, batch: int = 10) -> int:
        return await self._poll(self._user_sub, self.handle_user_deleted, timeout, batch)

    @staticmethod
    async def _poll(sub: Any, handler: Callable, timeout: float, batch: int) -> int:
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
        cleaner = asyncio.create_task(self._cleanup_loop())
        users = asyncio.create_task(self._loop(self.poll_user_deleted))
        sweeper = asyncio.create_task(self._sweep_loop())
        access = AccessConsumer(self.s, self.bus, build_access_follower(self.s, self.db))
        await access.setup()
        firm_access = asyncio.create_task(self._loop(access.poll))
        try:
            await self._loop(self.poll_scan)
        finally:
            firm_access.cancel()
            sweeper.cancel()
            cleaner.cancel()
            users.cancel()

    async def _loop(self, poll: Callable) -> None:
        while not self._stop.is_set():
            try:
                await poll(timeout=2.0)
            except Exception as exc:
                log.error("poll failed", extra=ctx(error=type(exc).__name__))
                await asyncio.sleep(2)

    async def _cleanup_loop(self) -> None:
        while not self._stop.is_set():
            try:
                n = await to_thread.run_sync(
                    cleanup_stale_uploads, self.db, self.storage, self.s.stale_upload_seconds
                )
                if n:
                    log.info("stale uploads removed", extra=ctx(count=n))
            except Exception as exc:
                log.error("cleanup failed", extra=ctx(error=type(exc).__name__))
            await asyncio.sleep(600)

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
        return n

    async def _sweep_loop(self) -> None:
        while not self._stop.is_set():
            try:
                await self.sweep_stuck()
            except Exception as exc:
                log.error("sweep failed", extra=ctx(error=type(exc).__name__))
            await asyncio.sleep(self.s.sweep_interval_seconds)

    def stop(self) -> None:
        self._stop.set()

    # ------------------------------------------------------------------ scan job
    async def handle_scan(self, msg: Any) -> None:
        deliveries = msg.metadata.num_delivered
        doc_id = None
        try:
            doc_id = str(decode(getattr(msg, "subject", ""), msg.data)["documentId"])
            await self.process(doc_id)
            await msg.ack()
        except (ValueError, KeyError, TypeError):  # poison message: not retryable
            log.error("malformed scan job", extra=ctx(deliveries=deliveries))
            await msg.term()
        except Exception as exc:
            log.error(
                "scan failed",
                extra=ctx(documentId=doc_id, deliveries=deliveries, error=type(exc).__name__),
            )
            if deliveries >= self.s.max_deliveries:
                await self._give_up(doc_id)
                await msg.term()
            else:
                await msg.nak(delay=min(self.backoff_base * 2 ** (deliveries - 1), 60))

    async def process(self, doc_id: str) -> str:
        """Returns the outcome: skipped | redelivered | scanned | failed."""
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
            data = await to_thread.run_sync(self.storage.get, doc["storage_key"])
        except ObjectMissingError:
            await self._fail(doc, "object_missing", tsv)
            return "failed"
        t0 = asyncio.get_running_loop().time()
        try:
            result: ScanResult = await to_thread.run_sync(self.scan_fn, data, "")
        except ScanError:
            await self._fail(doc, "unreadable", tsv)
            return "failed"
        except ocr.OcrError:
            raise  # engine problem on this host: retry, perhaps elsewhere
        elapsed = asyncio.get_running_loop().time() - t0
        if result.source == "ocr":
            await to_thread.run_sync(self._store_pages, doc, result)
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
            await to_thread.run_sync(self.db.get_document, doc["id"]), payload
        )
        return "scanned"

    def _store_pages(self, doc: dict[str, Any], result: ScanResult) -> None:
        for i, page in enumerate(result.prepared_pages):
            self.storage.put(
                self.storage.page_key(doc["storage_key"], i), array_to_png(page), "image/png"
            )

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
        await self._publish_outcome(await to_thread.run_sync(self.db.get_document, doc["id"]), None)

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
            await self.bus.publish(
                self.s.event_subject("failed"),
                {**base, "status": doc["status"], "reason": doc["failure_reason"] or "failed"},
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
        except Exception as exc:
            log.error("user deletion failed", extra=ctx(error=type(exc).__name__))
            await msg.nak(delay=5)
            return
        log.info("documents of deleted user removed", extra=ctx(count=n))
        try:
            await self._confirm_erasure(user_id)
        except Exception as exc:
            # the deletion is repeatable: the redelivery deletes nothing more and confirms again
            log.error("erasure confirmation not published", extra=ctx(error=type(exc).__name__))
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


async def amain() -> None:
    settings = Settings()
    configure_logging(settings.log_level)
    db = Database(settings.database_url, settings.db_schema)
    await to_thread.run_sync(db.open)
    bus = Bus(settings)
    await bus.connect()
    worker = Worker(settings, db, Storage(settings), bus)
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, worker.stop)
        except NotImplementedError:  # Windows
            signal.signal(sig, lambda *_: worker.stop())
    try:
        await worker.run()
    finally:
        await bus.close()
        db.close()


def main() -> None:
    asyncio.run(amain())


if __name__ == "__main__":
    main()
