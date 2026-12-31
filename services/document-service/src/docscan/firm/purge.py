"""The daily purge of the bin (AF11, flag ``firm.bin_purge``, targeting key: the firm).

A firm file that has been in the bin for ``BIN_RETENTION_DAYS`` (30) is deleted for good (every
version's bytes first, then the rows, so an interrupted run is repeated safely), unless a retention
rule still holds it (``docscan.firmretention``: the kind's rule, or the entity's own period and
legal hold, AF28) or the file itself is on hold (``model.on_hold``, L1-12): then it is not deleted
but archived: out of the bin, back among the folders as ``archived`` and internal (never shared),
where a member may delete it again once the rule lets go. Nothing here reads a file's content.
Events and logs carry ids and the outcome only.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from docscan.clients.bus import Bus
from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.firmretention import RetentionRules, effective
from docscan.flags import FIRM_BIN_PURGE, FlagClient
from docscan.logs import ctx

from .model import ARCHIVED, Activity
from .repository import FileRepository
from .retention_repository import EntityRetentionRepository
from .store_repository import StoreRepository

log = logging.getLogger("docscan.firm.purge")
EVENT_NAMESPACE = uuid.UUID("0e7b6f58-2c4d-4a1e-8c33-7d9f1b5a2e64")
SYSTEM_ACTOR = "system:bin-purge"
DELETED, ARCHIVED_OUTCOME = "deleted", "archived"


@dataclass(frozen=True)
class PurgeResult:
    deleted: int = 0
    archived: int = 0
    skipped: int = 0

    def __add__(self, other: PurgeResult) -> PurgeResult:
        return PurgeResult(
            self.deleted + other.deleted,
            self.archived + other.archived,
            self.skipped + other.skipped,
        )


class BinPurge:
    def __init__(
        self,
        settings: Settings,
        repos: tuple[FileRepository, StoreRepository, EntityRetentionRepository],
        shared: tuple[Storage, FlagClient, Bus | None],
        retention: RetentionRules,
    ):
        self.s, self.retention = settings, retention
        self.files, self.store, self.entities = repos
        self.storage, self.flags, self.bus = shared

    def sweep(self, now: datetime | None = None) -> tuple[PurgeResult, list[dict[str, Any]]]:
        """One idempotent pass over every firm with the flag on: the counts and the events to
        publish (``publish``). Blocking: call it in a thread."""
        moment = now or datetime.now(UTC)
        cutoff = moment - timedelta(days=self.s.bin_retention_days)
        total = PurgeResult()
        events: list[dict[str, Any]] = []
        for firm in self.store.firms_with_expired_bin(cutoff):
            if not self.flags.enabled(FIRM_BIN_PURGE, firm):
                continue
            result, firm_events = self._firm(firm, cutoff, moment.date())
            total, events = total + result, events + firm_events
        if total.deleted or total.archived:
            log.info(
                "bin purged",
                extra=ctx(deleted=total.deleted, archived=total.archived, skipped=total.skipped),
            )
        return total, events

    def _firm(
        self, firm: str, cutoff: datetime, today: date
    ) -> tuple[PurgeResult, list[dict[str, Any]]]:
        total = PurgeResult()
        events: list[dict[str, Any]] = []
        while True:
            rows = self.store.expired_bin(firm, cutoff, self.s.bin_purge_batch)
            if not rows:
                return total, events
            progressed = 0
            for row in rows:
                outcome = self._one(row, today)
                if outcome is None:
                    total += PurgeResult(skipped=1)
                    continue
                progressed += 1
                total += PurgeResult(
                    deleted=int(outcome == DELETED), archived=int(outcome == ARCHIVED_OUTCOME)
                )
                if row["client_id"] is not None:  # AF14a: the event names a client group
                    events.append(self._event(row, outcome))
            if progressed == 0:  # only rows that could not be handled: try again at the next run
                return total, events

    def _one(self, row: dict[str, Any], today: date) -> str | None:
        firm = str(row["firm_id"])
        setting = self.entities.setting(firm, row["entity_id"])  # AF28: the entity's own period
        ruled = effective(self.retention, row["kind"], row["year"], setting).held(today)
        if ruled or self.entities.on_hold(firm, row["id"]):
            line = Activity(SYSTEM_ACTOR, "system", note="retention_hold")
            saved = self.files.update(
                firm,
                row["id"],
                row["version"],
                {"deleted_at": None, "doc_status": ARCHIVED, "archived_at": datetime.now(UTC),
                 "shared": False},
                [line],
            )  # fmt: skip
            return ARCHIVED_OUTCOME if saved is not None else None
        try:
            self.storage.delete_prefix(self.storage.firm_file_prefix(firm, row["id"]))
        except Exception as exc:
            log.error("purge failed", extra=ctx(fileId=str(row["id"]), error=type(exc).__name__))
            return None
        return DELETED if self.store.delete_file(firm, row["id"]) else None

    @staticmethod
    def _event(row: dict[str, Any], outcome: str) -> dict[str, Any]:
        event_id = uuid.uuid5(EVENT_NAMESPACE, f"{outcome}:{row['id']}")
        return {
            "eventId": str(event_id),
            "occurredAt": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "firmId": str(row["firm_id"]),
            "documentId": str(row["id"]),
            "clientId": str(row["client_id"]),
            "actorId": None,
            "outcome": outcome,
        }

    async def publish(self, events: list[dict[str, Any]]) -> None:
        """A derived feed: a failed publish is logged (ids only) and never undoes the purge."""
        if self.bus is None:
            return
        for payload in events:
            try:
                await self.bus.publish(
                    self.s.event_subject("file_purged"), payload, msg_id=payload["eventId"]
                )
            except Exception:
                log.error("could not publish file_purged", extra=ctx(fileId=payload["documentId"]))
