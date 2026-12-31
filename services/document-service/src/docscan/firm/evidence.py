"""Firm files attached to an anti-money-laundering file (L1-12, ЗМИП чл. 67 and чл. 83, ал. 4).

Such a file (``confidential_reason`` ``aml_evidence``) is on hold (``model.on_hold``): the bin purge
and the per-entity deletion leave it alone. compliance-service, which knows the AML files, says when
none references it any more (``compliance.aml.evidence_released.v1``, ids only):

* ``retention_ended``: the AML file was deleted at the end of its retention, so the file is deleted
  with every stored object, its versions and history. Two things can still postpone that, and the
  daily ``sweep`` then deletes it once they are over: a partner's legal hold on the entity, and the
  accounting or tax period of a kind that has one (an invoice shown as evidence of funds is still an
  invoice). ``other`` and a file without a kind follow the AML period alone.
* ``detached``: it only left a draft: the hold ends, the file stays confidential, nothing goes.

A mark is provisional until compliance-service confirms the reference, because whoever marked the
file may have died before making it, or the reference was refused. The worker asks about marks older
than ``CONFIRM_AFTER`` (``document.evidence_unconfirmed``) every day until there is an answer
(``compliance.aml.evidence_checked.v1``). "Referenced" confirms the mark, "not referenced" ends the
hold and nothing else, each for the very mark asked about. No answer: the file stays held.

A file marked again since is another AML file's evidence and stays. A file that is not marked is
never deleted here. No flag: a deletion that follows another service's is not switchable
(``firm.compliance`` guards the feature). Logs carry ids and counts and never
say what the hold was for.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import partial
from typing import Any

from docscan.clients.bus import Bus
from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.firmretention import EntityRetention, RetentionRules, effective
from docscan.logs import ctx

from .evidence_repository import EvidenceRepository
from .model import AML_EVIDENCE
from .retention_repository import EntityRetentionRepository

log = logging.getLogger("docscan.firm.evidence")

RETENTION_ENDED, DETACHED = "retention_ended", "detached"
REASONS = (RETENTION_ENDED, DETACHED)
SYSTEM_ACTOR = "system:file-hold"
GENERIC_KINDS = (None, "other")
EVENT_NAMESPACE = uuid.UUID("5b1f0c1e-7a7d-4a53-9a0e-3f6f5f0f8a43")
# The file is marked just before the reference is added, so a release decided in between can name a
# file whose newest mark is a moment older: a mark this fresh keeps the file from being deleted.
FRESH_MARK = timedelta(minutes=10)
CONFIRM_AFTER = timedelta(hours=1)  # far longer than the two calls of one attachment take
QUESTION_ITEMS = 200


@dataclass(frozen=True)
class Checked:
    """compliance-service's answer about one mark."""

    file_id: uuid.UUID
    marked_at: datetime
    referenced: bool


@dataclass(frozen=True)
class Release:
    firm_id: str
    file_ids: tuple[uuid.UUID, ...]
    reason: str
    at: datetime


@dataclass
class Outcome:
    """What became of the files of one release or sweep; ``gone`` are the rows as they were."""

    gone: list[dict[str, Any]]
    kept: int = 0
    failed: int = 0
    unmarked: int = 0


def kept_by_other_rule(
    rules: RetentionRules, row: dict[str, Any], setting: EntityRetention | None, today: datetime
) -> bool:
    """Whether something besides the AML period still keeps a released file."""
    if setting is not None and setting.legal_hold:
        return True
    if row["kind"] in GENERIC_KINDS:
        return False
    return effective(rules, row["kind"], row["year"], setting).held(today.date())


class EvidenceService:
    def __init__(
        self,
        settings: Settings,
        repos: tuple[EvidenceRepository, EntityRetentionRepository],
        shared: tuple[Storage, Bus | None],
        rules: RetentionRules,
    ):
        self.s, self.rules = settings, rules
        self.repo, self.entities = repos
        self.storage, self.bus = shared

    def apply(self, release: Release, now: datetime | None = None) -> Outcome:
        """One release, safe to repeat: a file already gone or no longer held is skipped. Blocking:
        call it in a thread, then ``publish`` what is gone."""
        moment = now or datetime.now(UTC)
        outcome = Outcome([])
        for file_id in release.file_ids:
            row = self.repo.find(release.firm_id, file_id)
            if row is None:
                continue
            if row["confidential_reason"] != AML_EVIDENCE:
                outcome.unmarked += 1
            elif release.reason == DETACHED:
                self._detach(release, file_id)
            elif self.repo.release(release.firm_id, file_id, release.at - FRESH_MARK):
                self._delete(row, moment, outcome)
            else:
                outcome.kept += 1
        self._log(outcome)
        return outcome

    def _detach(self, release: Release, file_id: uuid.UUID) -> None:
        """A mark about as old as the release may belong to a reference being made: ask first."""
        firm, marked_by = release.firm_id, release.at - FRESH_MARK
        if not self.repo.end_hold(firm, file_id, marked_by, SYSTEM_ACTOR):
            self.repo.doubt(firm, file_id)

    def answered(self, firm_id: str, answers: tuple[Checked, ...]) -> int:
        """Confirms or ends provisional holds; returns how many ended. Safe to repeat: an answer
        about a mark that was renewed, released or already settled changes nothing."""
        ended = 0
        for a in answers:
            if a.referenced:
                self.repo.confirm(firm_id, a.file_id, a.marked_at)
            elif self.repo.end_provisional_hold(firm_id, a.file_id, a.marked_at, SYSTEM_ACTOR):
                ended += 1
        if ended:
            log.info("provisional holds ended", extra=ctx(count=ended))
        return ended

    def questions(self, now: datetime | None = None) -> list[dict[str, Any]]:
        """``document.evidence_unconfirmed`` payloads for every firm's marks old enough to ask."""
        moment = now or datetime.now(UTC)
        out: list[dict[str, Any]] = []
        for firm in self.repo.firms_with_unconfirmed():
            rows = self.repo.unconfirmed(firm, moment - CONFIRM_AFTER)
            out += [
                _question(firm, rows[i : i + QUESTION_ITEMS], moment)
                for i in range(0, len(rows), QUESTION_ITEMS)
            ]
        return out

    async def ask(self, questions: list[dict[str, Any]]) -> None:
        """A question that could not be sent is asked again by the next pass."""
        if self.bus is None:
            return
        for payload in questions:
            await self.bus.publish(
                self.s.event_subject("evidence_unconfirmed"), payload, msg_id=payload["eventId"]
            )

    def sweep(self, now: datetime | None = None) -> Outcome:
        """Released files of every firm that were kept or could not be deleted before."""
        moment = now or datetime.now(UTC)
        outcome = Outcome([])
        for firm in self.repo.firms_with_released():
            for row in self.repo.released(firm):
                self._delete(row, moment, outcome)
        self._log(outcome)
        return outcome

    def _delete(self, row: dict[str, Any], now: datetime, outcome: Outcome) -> None:
        firm = str(row["firm_id"])
        setting = self.entities.setting(firm, row["entity_id"])
        other = kept_by_other_rule(self.rules, row, setting, now)
        if other and not self.repo.firm_is_gone(firm):
            outcome.kept += 1
            return
        remove = partial(self.storage.delete_prefix, self.storage.firm_file_prefix(firm, row["id"]))
        try:
            deleted = self.repo.delete_released(firm, row["id"], remove)
        except Exception as exc:  # the row stays released: a redelivery or the sweep tries again
            outcome.failed += 1
            failure = ctx(fileId=str(row["id"]), error=type(exc).__name__)
            log.warning("file not deleted", extra=failure)
            return
        if deleted:
            outcome.gone.append(row)

    @staticmethod
    def _log(outcome: Outcome) -> None:
        if outcome.gone or outcome.failed:
            counts = ctx(deleted=len(outcome.gone), kept=outcome.kept, failed=outcome.failed)
            log.info("held files deleted", extra=counts)

    async def publish(self, gone: list[dict[str, Any]]) -> None:
        """The search feed's removal of the deleted files that were not in the bin. A derived feed:
        a failed publish is logged and never undoes the deletion."""
        for row in gone:
            if self.bus is None or row["client_id"] is None or row["deleted_at"] is not None:
                continue
            payload = removed_from_search(row)
            try:
                await self.bus.publish(
                    self.s.search_subject("removed"), payload, msg_id=payload["eventId"]
                )
            except Exception:
                log.warning("could not publish the search feed", extra=ctx(fileId=str(row["id"])))


def _stamp(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _question(firm: str, rows: list[dict[str, Any]], now: datetime) -> dict[str, Any]:
    return {
        "eventId": str(uuid.uuid4()),
        "occurredAt": _stamp(now),
        "firmId": firm,
        "actorId": None,
        "items": [
            {"documentId": str(r["id"]), "markedAt": _stamp(r["aml_evidence_at"])} for r in rows
        ],
    }


def removed_from_search(row: dict[str, Any]) -> dict[str, Any]:
    """``search.doc.removed.v1`` of a deleted file, by nobody (the system)."""
    return {
        "eventId": str(uuid.uuid5(EVENT_NAMESPACE, str(row["id"]))),
        "occurredAt": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "firmId": str(row["firm_id"]),
        "actorId": None,
        "docType": "file",
        "docId": str(row["id"]),
        "clientId": str(row["client_id"]),
        "state": row["status"],
    }
