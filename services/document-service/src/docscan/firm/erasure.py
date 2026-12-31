"""Retention and deletion per entity of a client (AF28, flag ``firm.data_protection``, targeting key
the firm).

A partner sets, for one entity of a client group, a retention period of the firm's own
(``keepYears``, counted from the closure year when ``closedOn`` is set) that replaces the per-kind
rules of AF11 for that entity's files, and a legal hold that keeps all of them. After retention
ends the partner deletes the entity's files: ``plan`` (the dry run) lists what would go and what
is kept, ``erase`` deletes the bytes of every due file from the object store and leaves its row as
a tombstone (``retention_repository.erase_file``), then writes one erasure run with ids and counts.
In the run's own transaction the entity's journal imports (previews and confirmed, with their lines)
and its account mapping are deleted too (AF41, ``journal_repository.erase_entity_journal``); their
counts go to the log only. A run for the nil UUID leaves the client group's own journal data alone
(that key is the group's, not an entity's); the group's data has no deletion path here.

A file that is on hold itself (``model.on_hold``, L1-12) is never due: it is counted among the kept
files, with those without an end date (``kept.held``), and nothing says what the hold is for.

Refused while the entity has a legal hold (409 ``legal_hold``) or files still being taken in
(``uploading`` or ``to_sort``: 409 ``open_files``); open work in work-service is checked by the BFF
before it calls (this service does not call work-service). Every route decides ``client.offboard``
(partners) on the client group and leaves a decision record with its id. Logs carry ids and counts.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from functools import partial
from typing import Any

from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.firmretention import Effective, RetentionRules, effective
from docscan.flags import FIRM_DATA_PROTECTION, FlagClient
from docscan.logs import ctx
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found
from docscan.schemas.records import if_match_version

from .access import FileAccess
from .journal_model import NIL
from .journal_repository import erase_entity_journal
from .model import on_hold
from .retention_repository import EntityRetentionRepository, RunStep, setting_of

log = logging.getLogger("docscan.firm.erasure")

PERMISSION = "client.offboard"
OPEN_STATUSES = ("uploading", "to_sort")  # bytes or a place not settled yet
PLAN_ITEMS = 200


def _utc_now() -> datetime:
    return datetime.now(UTC)


def stamp(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


@dataclass
class Plan:
    """What a run would do today: the due files with their retention, the kept ones, blockers."""

    due: list[tuple[dict[str, Any], Effective]] = field(default_factory=list)
    kept: list[Effective] = field(default_factory=list)
    open_files: int = 0
    legal_hold: bool = False
    on_hold: int = 0  # files on hold themselves, kept with no end date yet

    @property
    def blockers(self) -> list[str]:
        return [code for code, on in (("legal_hold", self.legal_hold),
                                      ("open_files", self.open_files > 0)) if on]  # fmt: skip


@dataclass
class Tally:
    files: int = 0
    versions: int = 0
    statements: int = 0
    bytes: int = 0
    failed: int = 0
    held: int = 0  # put on hold after the plan was made

    def add(self, row: dict[str, Any]) -> None:
        self.files += 1
        self.versions += int(row["versions"])
        self.statements += int(bool(row["statement"]))
        self.bytes += int(row["size"]) + int(row["version_bytes"])


def setting_view(row: dict[str, Any]) -> dict[str, Any]:
    """contracts/openapi/document.yaml ``EntityRetention``."""
    closed = row["closed_on"]
    return {
        "clientId": str(row["client_id"]), "entityId": str(row["entity_id"]),
        "closedOn": closed.isoformat() if closed else None, "keepYears": row["keep_years"],
        "legalHold": bool(row["legal_hold"]), "version": row["version"],
        "updatedBy": row["updated_by"], "updatedAt": stamp(row["updated_at"]),
    }  # fmt: skip


def run_view(row: dict[str, Any]) -> dict[str, Any]:
    """contracts/openapi/document.yaml ``EntityErasure``: ids, a time and counts."""
    keys = ("files", "versions", "statements", "bytes", "kept", "failed")
    return {
        "id": str(row["id"]), "clientId": str(row["client_id"]),
        "entityId": str(row["entity_id"]), "actorId": row["actor_id"], "at": stamp(row["at"]),
        **{k: int(row[k]) for k in keys},
    }  # fmt: skip


class EntityRetentionService:
    def __init__(
        self,
        settings: Settings,
        repo: EntityRetentionRepository,
        deps: tuple[FileAccess, FlagClient, Storage, RetentionRules],
        now: Callable[[], datetime] = _utc_now,
    ):
        self.s, self.repo, self._now = settings, repo, now
        self.access, self.flags, self.storage, self.rules = deps
        self.files: Any = None  # FileService: the search feed's removal of an erased file

    # gate and decision -----------------------------------------------------------------------
    def _firm(self, principal: Principal, client: str) -> str:
        firm = principal.firm
        if firm is None or not self.flags.enabled(FIRM_DATA_PROTECTION, firm):
            raise not_found("not_found")
        self.access.require_permission(
            principal, PERMISSION, {"type": "client", "id": client, "client": client}
        )
        return firm

    def _setting_row(self, firm: str, client: str, entity: str) -> dict[str, Any] | None:
        """The entity's setting; an entity another client group holds is 404."""
        row = self.repo.get(firm, entity)
        if row is not None and str(row["client_id"]) != client:
            raise not_found("not_found")
        return row

    # settings --------------------------------------------------------------------------------
    def list(self, principal: Principal, client: str) -> dict[str, Any]:
        firm = self._firm(principal, client)
        return {"items": [setting_view(r) for r in self.repo.of_client(firm, client)]}

    def put(
        self, principal: Principal, entity: str, body: dict[str, Any], if_match: str | None
    ) -> dict[str, Any]:
        client = body["client_id"]
        firm = self._firm(principal, client)
        current = self._setting_row(firm, client, entity)
        expected = if_match_version(if_match) if if_match is not None else None
        row = {**body, "entity_id": entity, "updated_by": principal.subject}
        saved = self.repo.save(firm, row, expected)
        if saved is None:
            version = current["version"] if current else None
            raise ProblemError(
                409, "record_changed", "The record changed", extra={"currentVersion": version}
            )
        log.info("entity retention set", extra=ctx(entityId=entity, hold=saved["legal_hold"]))
        return setting_view(saved)

    # the deletion run ------------------------------------------------------------------------
    def _plan(self, firm: str, client: str, entity: str, today: date) -> Plan:
        setting = setting_of(self._setting_row(firm, client, entity))
        plan = Plan(legal_hold=setting is not None and setting.legal_hold)
        for row in self.repo.entity_files(firm, client, entity):
            if row["deleted_at"] is None and row["status"] in OPEN_STATUSES:
                plan.open_files += 1
            rule = effective(self.rules, row["kind"], row["year"], setting)
            if on_hold(row):
                plan.on_hold += 1
            elif rule.held(today):
                plan.kept.append(rule)
            else:
                plan.due.append((row, rule))
        return plan

    def plan(self, principal: Principal, client: str, entity: str) -> dict[str, Any]:
        """The dry run: nothing changes."""
        firm = self._firm(principal, client)
        today = self._now().date()
        plan = self._plan(firm, client, entity, today)
        tally = Tally()
        for row, _ in plan.due:
            tally.add(row)
        until = [k.keep_until for k in plan.kept if k.keep_until is not None]
        return {
            "clientId": client, "entityId": entity, "today": today.isoformat(),
            "blockers": plan.blockers, "openFiles": plan.open_files,
            "due": {"files": tally.files, "versions": tally.versions,
                    "statements": tally.statements, "bytes": tally.bytes},
            "kept": {"files": len(plan.kept) + plan.on_hold, "held": plan.on_hold,
                     "until": max(until).isoformat() if until else None},
            "items": [_item(row, rule) for row, rule in plan.due[:PLAN_ITEMS]],
            "truncated": len(plan.due) > PLAN_ITEMS,
        }  # fmt: skip

    def erase(self, principal: Principal, client: str, entity: str) -> dict[str, Any]:
        """Deletes the due files' bytes and marks their rows; one erasure run with the counts."""
        firm = self._firm(principal, client)
        moment = self._now()
        plan = self._plan(firm, client, entity, moment.date())
        if plan.blockers:
            raise ProblemError(409, plan.blockers[0], "The entity's files cannot be deleted now",
                               extra={"blockers": plan.blockers})  # fmt: skip
        if not plan.due:
            raise ProblemError(409, "nothing_due", "No file of the entity is due for deletion")
        erasure_id = uuid.uuid4()
        tally = Tally()
        for row, _ in plan.due:
            self._erase_one(principal, (firm, client, erasure_id), row, tally)
        journal = _journal_step(firm, client, entity)  # AF41, same transaction as the run
        run, removed = self.repo.add_run(firm, {
            "id": erasure_id, "client_id": client, "entity_id": entity,
            "actor_id": principal.subject, "act_id": principal.actor, "at": moment,
            "files": tally.files, "versions": tally.versions, "statements": tally.statements,
            "bytes": tally.bytes, "kept": len(plan.kept) + plan.on_hold + tally.held,
            "failed": tally.failed,
        }, also=journal)  # fmt: skip
        counts = ctx(erasureId=str(erasure_id), entityId=entity, files=tally.files,
                     failed=tally.failed, **removed)  # fmt: skip
        log.info("entity files erased", extra=counts)
        return run_view(run)

    def _erase_one(
        self,
        principal: Principal,
        where: tuple[str, str, uuid.UUID],
        row: dict[str, Any],
        tally: Tally,
    ) -> None:
        firm, client, erasure_id = where
        if self.repo.on_hold(firm, row["id"]):
            tally.held += 1
            return
        try:
            self.storage.delete_prefix(self.storage.firm_file_prefix(firm, row["id"]))
        except Exception as exc:  # the row stays as it was: the next run tries again
            tally.failed += 1
            log.error("erasure failed", extra=ctx(fileId=str(row["id"]), error=type(exc).__name__))
            return
        if not self.repo.erase_file(firm, row["id"], erasure_id):
            return
        tally.add(row)
        if row["deleted_at"] is None and self.files is not None:  # a binned file left search before
            self.files.announce_from_thread(
                principal, {**row, "firm_id": firm, "client_id": client}, removed=True
            )

    def runs(self, principal: Principal, client: str, entity: str) -> dict[str, Any]:
        firm = self._firm(principal, client)
        self._setting_row(firm, client, entity)
        return {"items": [run_view(r) for r in self.repo.runs(firm, client, entity)]}


def _journal_step(firm: str, client: str, entity: str) -> RunStep | None:
    """The entity's journal erasure for the run's transaction. None for the nil UUID: that is the
    journal key of the client group as a whole (``journal_model.NIL``), never an entity, so a run
    asked for it (a file filed under the nil id) must not delete the group's journal data."""
    if entity == NIL:
        return None
    return partial(erase_entity_journal, scope=(firm, client, entity))


def _item(row: dict[str, Any], rule: Effective) -> dict[str, Any]:
    return {
        "id": str(row["id"]), "name": row["name"], "kind": row["kind"], "year": row["year"],
        "status": row["status"], "binned": row["deleted_at"] is not None,
        "keepUntil": rule.keep_until.isoformat() if rule.keep_until else None,
        "rule": rule.source,
    }  # fmt: skip
