"""Firm document sorting use cases (AF12, flag ``firm.document_sorting``).

* ``arrival``: a file that came without a kind is read (text layer, else local Tesseract, in the
scan sandbox),
  sorted by the template rules and either given its kind (status ``received``) or left in
  ``to_sort`` with the best
  guess for a person. No model and no cloud OCR; the text is never stored, only the few fields
  filing needs.
* ``assign``: a person gives a kind to a file in the queue (or corrects one the rules gave). The
decision is kept as a
  labelled example (ids and codes) and can teach the firm a keyword for the kind, which every later
  arrival uses.
* The firm's keywords: list, add, remove.

Events carry ids and codes only: ``document.sorted`` and ``document.to_sort``.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Any, Protocol

from anyio import from_thread
from psycopg.types.json import Jsonb

from docscan.clients.bus import Bus
from docscan.clients.storage import ObjectMissingError, Storage
from docscan.config import Settings
from docscan.firmsort.engine import FirmKeyword, FirmSorter, SortResult
from docscan.firmsort.read import TextReader
from docscan.flags import FIRM_DOCUMENT_SORTING, FlagClient
from docscan.logs import ctx
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found
from docscan.schemas.records import require_version

from .access import READ, WRITE, FileAccess
from .model import ARRIVALS, KINDS, RECEIVED, TO_SORT, Activity
from .sort_model import (
    DECIDED_BY_PERSON,
    DECIDED_BY_RULES,
    KEYWORD_LIMIT,
    SYSTEM_ACTOR,
    UNREADABLE,
    Arrival,
    SortEvent,
    clean_keyword,
)
from .sort_repository import SortRepository

log = logging.getLogger("docscan.firm.sorting")
EVENT_NAMESPACE = uuid.UUID("0d5c0f6e-67a8-4b3b-9b7d-6e6cf0d0a3f4")
FIRM_WIDE = {"client": None, "entity": None}


class FileEditing(Protocol):
    """The part of the firm file use cases a person's decision goes through."""

    def get(self, principal: Principal, file_id: str) -> dict[str, Any]: ...

    def edit(
        self, principal: Principal, file_id: str, if_match: str | None, patch: dict[str, Any]
    ) -> dict[str, Any]: ...


def _now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class SortingService:
    def __init__(
        self,
        settings: Settings,
        repo: SortRepository,
        access: FileAccess,
        storage: Storage,
        parts: tuple[FlagClient, TextReader, FirmSorter, Bus | None],
    ):
        self.s, self.repo, self.access, self.storage = settings, repo, access, storage
        self.flags, self.reader, self.sorter, self.bus = parts
        self.files: FileEditing | None = None  # set by the wiring (config): the file use cases

    # ---------------------------------------------------------------- gate
    def enabled_for(self, firm: str) -> bool:
        return self.flags.enabled(FIRM_DOCUMENT_SORTING, firm)

    def require_enabled(self, principal: Principal) -> str:
        """The caller's firm; 404 as if the route were not there when the sorting is off for it."""
        firm = self.access.firm_of(principal)
        if not self.enabled_for(firm):
            raise not_found("not_found")
        return firm

    # ---------------------------------------------------------------- arrival
    def arrival(self, row: dict[str, Any]) -> Arrival | None:
        """What to do with a file that has just been accepted and has no kind; None when off.
        Blocking (storage, text reading, rules): call it in a worker thread."""
        firm = str(row["firm_id"])
        if not self.enabled_for(firm):
            return None
        try:
            text = self.reader.read(self.storage.get(row["storage_key"]), row["name"]).text
        except ObjectMissingError:
            raise ProblemError(409, "upload_missing", "The file has not been uploaded") from None
        except Exception as exc:  # a file the text cannot be read from waits for a person
            log.warning(
                "sorting could not read a file",
                extra=ctx(fileId=str(row["id"]), error=type(exc).__name__),
            )
            return self._left(row, None, UNREADABLE)
        keywords = [
            FirmKeyword(k["kind"], k["keyword"], k["weight"]) for k in self.repo.keywords(firm)
        ]
        result = self.sorter.sort(text, keywords)
        if result.accepted:
            return self._sorted(row, result)
        return self._left(row, result, result.reason)

    def _sorted(self, row: dict[str, Any], result: SortResult) -> Arrival:
        status = ARRIVALS.move(TO_SORT, RECEIVED, system=True).to
        changes: dict[str, Any] = {"kind": result.kind, "status": status}
        changes.update(self._columns(DECIDED_BY_RULES, result, None))
        if row.get("period") is None and result.fields.get("period"):
            changes["period"] = result.fields["period"]
        names = tuple(sorted(c for c in changes if c in {"kind", "period"}))
        line = Activity(
            SYSTEM_ACTOR, "system", TO_SORT, RECEIVED, names, f"rules {result.rules_version}"
        )
        return Arrival(changes, [line], [self._sorted_event(row, result)])

    def _left(self, row: dict[str, Any], result: SortResult | None, reason: str) -> Arrival:
        changes = self._columns(None, result, reason)
        event = SortEvent(
            "to_sort",
            {
                **self._head(row, str(row["id"])),
                "reason": reason,
                "docType": result.doc_type if result else None,
            },
        )
        return Arrival(changes, [], [event])

    @staticmethod
    def _columns(by: str | None, result: SortResult | None, reason: str | None) -> dict[str, Any]:
        """The ``firm_file`` columns of a sorting result (``FileRepository.update`` takes them)."""
        columns: dict[str, Any] = {"sort_by": by, "sort_reason": reason}
        if result is not None:
            columns |= {
                "sort_doc_type": result.doc_type,
                "sort_confidence": result.confidence,
                "sort_rules_version": result.rules_version,
                "sort_fields": Jsonb(result.fields) if result.fields else None,
            }
        return columns

    def _head(self, row: dict[str, Any], salt: str) -> dict[str, Any]:
        return {
            "eventId": str(uuid.uuid5(EVENT_NAMESPACE, f"{salt}:{row['version']}")),
            "occurredAt": _now(),
            "firmId": str(row["firm_id"]),
            "documentId": str(row["id"]),
            "clientId": str(row["client_id"]),
        }

    def _sorted_event(self, row: dict[str, Any], result: SortResult) -> SortEvent:
        payload = {
            **self._head(row, f"sorted:{DECIDED_BY_RULES}"),
            "actorId": None,
            "kind": result.kind,
            "docType": result.doc_type,
            "decidedBy": DECIDED_BY_RULES,
            "rulesVersion": result.rules_version,
        }
        return SortEvent("sorted", payload)

    async def announce(self, arrival: Arrival | None, actor: str | None = None) -> None:
        """Publishes the events of a saved change. A derived feed: a failure is logged (ids only)
        and never fails the change that was already saved."""
        if arrival is None or self.bus is None:
            return
        for event in arrival.events:
            payload = {**event.payload, "actorId": actor}
            try:
                await self.bus.publish(
                    self.s.event_subject(event.name), payload, msg_id=payload["eventId"]
                )
            except Exception:
                log.error("could not publish a sorting event", extra=ctx(name=event.name))

    def _announce_from_thread(self, arrival: Arrival, actor: str) -> None:
        try:
            from_thread.run(self.announce, arrival, actor)
        except RuntimeError:  # not in a worker thread (a direct call): nothing to publish to
            log.warning("sorting events skipped")

    # ---------------------------------------------------------------- a person decides
    def assign(
        self, principal: Principal, file_id: str, if_match: str | None, body: dict[str, Any]
    ) -> dict[str, Any]:
        """Gives ``body['kind']`` to a file waiting in the queue, or corrects one the rules sorted.
        Keeps
        the decision as a labelled example and, when asked, teaches the firm a keyword for the
        kind."""
        firm = self.require_enabled(principal)
        self.access.require(principal, WRITE, FIRM_WIDE)  # a contact or a reader never sorts
        files = self._files()
        kind = body["kind"]
        keyword = self._keyword_row(body.get("learn"), kind, principal)
        current = files.get(principal, file_id)
        row = self._sortable(current)
        require_version(if_match, current["version"])
        if keyword is not None and self.repo.count_keywords(firm) >= KEYWORD_LIMIT:
            raise ProblemError(422, "keyword_limit", "The firm has taught the most keywords")
        patch = {k: body[k] for k in ("kind", "docType") if body.get(k) is not None}
        edited = files.edit(principal, file_id, if_match, patch)
        example = {
            "id": uuid.uuid4(), "file_id": uuid.UUID(file_id), "kind": kind,
            "guessed_type": row.get("docType"), "guessed_reason": row.get("reason"),
            "rules_version": row.get("rulesVersion"), "labelled_by": principal.audit_actor,
        }  # fmt: skip
        if keyword is not None:
            keyword["example_id"] = example["id"]
        self.repo.record_person_sort(firm, example, keyword)
        log.info("firm file sorted by a person", extra=ctx(fileId=file_id, kind=kind))
        # AF14a: a file with no client yet (unknown e-mail sender) is sorted without an event
        events = [self._person_event(edited, row)] if edited["data"].get("clientId") else []
        self._announce_from_thread(Arrival({}, [], events), principal.audit_actor)
        return files.get(principal, file_id)

    @staticmethod
    def _person_event(edited: dict[str, Any], guess: dict[str, Any]) -> SortEvent:
        data = edited["data"]
        return SortEvent(
            "sorted",
            {
                "eventId": str(uuid.uuid4()),
                "occurredAt": _now(),
                "firmId": edited["firmId"],
                "documentId": edited["id"],
                "clientId": data["clientId"],
                "kind": data["kind"],
                "docType": guess.get("docType"),
                "decidedBy": DECIDED_BY_PERSON,
                "rulesVersion": guess.get("rulesVersion"),
            },
        )

    def _sortable(self, envelope: dict[str, Any]) -> dict[str, Any]:
        """The ``sorting`` data of a file a person may sort: in the queue, or sorted by the
        rules."""
        key = envelope["status"]["key"]
        sorting = envelope["data"].get("sorting") or {}
        waiting = key == TO_SORT
        corrects = key == RECEIVED and sorting.get("decidedBy") == DECIDED_BY_RULES
        if not (waiting or corrects) or envelope["data"].get("deletedAt"):
            raise ProblemError(
                409, "transition_not_allowed", "The file is not waiting to be sorted"
            )
        return sorting

    def _files(self) -> FileEditing:
        if self.files is None:
            raise not_found("not_found")
        return self.files

    # ---------------------------------------------------------------- the firm's keywords
    def _keyword_row(
        self, learn: dict[str, Any] | None, kind: str, principal: Principal
    ) -> dict[str, Any] | None:
        if learn is None:
            return None
        text = clean_keyword(learn["text"])
        if text is None:
            raise ProblemError(
                422, "keyword_not_allowed", "Use a short phrase of words, no long numbers"
            )
        weight = learn.get("weight")
        return {
            "id": uuid.uuid4(),
            "kind": kind,
            "keyword": text,
            "weight": float(self.sorter.rules.firm_keyword_weight if weight is None else weight),
            "created_by": principal.audit_actor,
        }

    def keywords(self, principal: Principal) -> list[dict[str, Any]]:
        firm = self.require_enabled(principal)
        self.access.require(principal, READ, FIRM_WIDE)
        return [_keyword_view(k) for k in self.repo.keywords(firm)]

    def add_keyword(self, principal: Principal, body: dict[str, Any]) -> dict[str, Any]:
        firm = self.require_enabled(principal)
        self.access.require(principal, WRITE, FIRM_WIDE)
        kind = body["kind"]
        if kind not in KINDS:
            raise ProblemError(422, "unknown_kind", "Not a kind of file")
        row = self._keyword_row(
            {"text": body["text"], "weight": body.get("weight")}, kind, principal
        )
        if self.repo.count_keywords(firm) >= KEYWORD_LIMIT:
            raise ProblemError(422, "keyword_limit", "The firm has taught the most keywords")
        assert row is not None
        return _keyword_view(self.repo.add_keyword(firm, row))

    def remove_keyword(self, principal: Principal, keyword_id: str) -> None:
        firm = self.require_enabled(principal)
        self.access.require(principal, WRITE, FIRM_WIDE)
        try:
            key = uuid.UUID(keyword_id)
        except ValueError:
            raise not_found("not_found") from None
        if not self.repo.delete_keyword(firm, key):
            raise not_found("not_found")


def _keyword_view(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "kind": row["kind"],
        "text": row["keyword"],
        "weight": float(row["weight"]),
        "createdBy": row["created_by"],
        "createdAt": row["created_at"].isoformat().replace("+00:00", "Z"),
    }
