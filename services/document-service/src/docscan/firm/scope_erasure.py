"""The deletion of a whole firm and of one client group (V48, ADR 0007), document-service's side.

identity-service asks whether anything stands against it, then announces it; this service deletes
the files with every stored object, their versions, statements and history, the exports, journal
imports, mappings and settings, and confirms with counts.

* Against a client group stand a partner's legal hold on an entity, a file whose retention is still
  running (the firm is a customer and must keep it) and a file attached to an AML file.
* Against a whole firm stands only a legal hold: how long records are kept is then the firm's own
  matter, which got its data first. Files attached to an AML file stay, out of everybody's reach,
  until compliance-service lets go of them; they are counted again every day and identity hears
  when there are fewer.

Once recorded, nothing of the scope can be written (migration 0020). The deleting begins when every
upload link given out before has run out and no export is being built any more, so nothing is stored
behind its back. Every step can be repeated. No flag: a deletion that follows another service's is
not switchable (``firm.data_erasure`` guards the request in identity-service).
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, date, datetime, timedelta
from functools import partial
from typing import Any

from docscan.clients.bus import Bus
from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.errortracking import ErrorContext, report_error
from docscan.firmretention import EntityRetention, RetentionRules, effective
from docscan.logs import ctx

from .export import BUILDING, COLLECTING
from .export_store import ExportStore
from .firm_export import QUEUED, RUNNING, folder
from .scope_erasure_repository import RULES, Scope, ScopeErasureRepository

log = logging.getLogger("docscan.firm.scope_erasure")

SERVICE = "document-service"
AML_RETENTION = "aml_retention"
FILES_PER_BATCH, ROWS_PER_BATCH = 100, 500
LEASE = timedelta(minutes=30)
WAIT_FOR_EXPORT = timedelta(minutes=2)
FIRST_RETRY, LAST_RETRY = timedelta(minutes=1), timedelta(hours=1)
RECOUNT = timedelta(days=1)


class RowsLeftError(RuntimeError):
    """A deletion that ended with rows of the scope still there; names the tables."""


def _stamp(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


class ScopeErasureService:
    def __init__(
        self,
        settings: Settings,
        repo: ScopeErasureRepository,
        shared: tuple[Storage, Bus | None, ExportStore],
        rules: RetentionRules,
    ):
        self.s, self.repo, self.rules = settings, repo, rules
        self.storage, self.bus, self.client_exports = shared

    # what identity asks and announces ----------------------------------------------------------
    def asked(self, scope: Scope, now: datetime | None = None) -> list[str]:
        """What stands against the deletion, as codes. One that began has nothing against it."""
        if self.repo.find(scope.request_id) is not None:
            return []
        with self.repo.fdb.bound(scope.firm_id) as c:
            return self._reasons(c, scope, (now or datetime.now(UTC)).date())

    def announced(self, scope: Scope, now: datetime | None = None) -> list[str] | None:
        """Records the deletion. The reasons when something stands against it (nothing is recorded
        then); None when it had been recorded before."""
        if self.repo.find(scope.request_id) is not None:
            return None
        moment = now or datetime.now(UTC)
        begin = moment + timedelta(seconds=self.s.upload_url_ttl)
        reasons = self.repo.record(
            scope, (moment, begin), partial(self._reasons, scope=scope, today=moment.date())
        )
        if reasons:
            log.warning("deletion refused", extra=ctx(requestId=str(scope.request_id)))
        else:
            log.info("deletion recorded", extra=ctx(requestId=str(scope.request_id)))
        return reasons

    def _reasons(self, c: Any, scope: Scope, today: date) -> list[str]:
        found = self.repo.reasons_in(c, scope)
        reasons = ["legal_hold"] if found["legal_hold"] else []
        if scope.client_id is None:
            return reasons
        if found["held"]:
            reasons.append("aml_retention_running")
        if any(self._kept(row, today) for row in self.repo.client_files_in(c, scope)):
            reasons.append("retention_running")
        return reasons

    def _kept(self, row: dict[str, Any], today: date) -> bool:
        setting = None
        if row["legal_hold"] is not None:
            setting = EntityRetention(row["closed_on"], row["keep_years"], bool(row["legal_hold"]))
        return effective(self.rules, row["kind"], row["year"], setting).held(today)

    # the job -----------------------------------------------------------------------------------
    def run_due(self, now: datetime | None = None) -> tuple[bool, dict[str, Any] | None]:
        """Works on one deletion that is due. Whether there was one, and the confirmation to
        publish: :meth:`confirmed` after it went out, or it is made again."""
        moment = now or datetime.now(UTC)
        run = self.repo.claim(moment, moment + LEASE)
        if run is None:
            return False, None
        scope = _scope(run)
        try:
            return True, self._work(scope, run, moment)
        except Exception as exc:
            wait = min(FIRST_RETRY * 2 ** min(max(run["attempts"], 1) - 1, 10), LAST_RETRY)
            name = type(exc).__name__
            failure = ctx(requestId=str(scope.request_id), attempts=run["attempts"], error=name)
            log.warning("deletion failed", extra=failure)
            report_error(exc, ErrorContext(kind="job", job="firm_erasure", extra={}))
            self.repo.postpone(scope.request_id, moment + wait, name)
            return True, None

    def _work(self, scope: Scope, run: dict[str, Any], now: datetime) -> dict[str, Any] | None:
        if self._export_running(scope):
            self.repo.postpone(scope.request_id, now + WAIT_FOR_EXPORT, None)
            return None
        self._delete_exports(scope)
        self._delete_files(scope)
        for table in RULES:
            while self.repo.delete_rows(scope, table, run["recorded_at"], ROWS_PER_BATCH):
                pass
        if left := self.repo.left(scope, run["recorded_at"]):
            raise RowsLeftError(", ".join(left))
        held = self.repo.held(scope)
        kept = [{"reason": AML_RETENTION, "count": held, "until": None}] if held else []
        if run["completed_at"] is not None and kept == run["kept"]:
            self.repo.finish(scope.request_id, kept, (now, now + RECOUNT))
            return None
        return self._confirmation(scope, kept, now)

    def confirmed(self, payload: dict[str, Any], now: datetime | None = None) -> None:
        """The confirmation went out: the deletion is complete here."""
        moment = now or datetime.now(UTC)
        request = uuid.UUID(payload["requestId"])
        self.repo.finish(request, payload["kept"], (moment, moment + RECOUNT))
        log.info("deletion completed", extra=ctx(requestId=payload["requestId"]))

    def again(self, scope: Scope, now: datetime | None = None) -> dict[str, Any] | None:
        """The confirmation of a deletion that is complete, for an announcement that came again."""
        run = self.repo.find(scope.request_id)
        if run is None or run["completed_at"] is None:
            return None
        return self._confirmation(scope, run["kept"], now or datetime.now(UTC))

    # the parts ---------------------------------------------------------------------------------
    def _client_exports(self, scope: Scope) -> list[dict[str, Any]]:
        jobs = self.client_exports.of_firm(scope.firm_id)
        return [j for j in jobs if scope.client_id in (None, j["clientId"])]

    def _export_running(self, scope: Scope) -> bool:
        whole = any(e["status"] in (QUEUED, RUNNING) for e in self.repo.exports(scope.firm_id))
        return whole or any(
            j["status"] in (COLLECTING, BUILDING) for j in self._client_exports(scope)
        )

    def _delete_exports(self, scope: Scope) -> None:
        """A firm-wide archive holds every client group's files, so it goes with any of them; the
        firm can make a new one."""
        for job in self._client_exports(scope):
            self.client_exports.remove(scope.firm_id, job["id"], keep_job=False)
        for export in self.repo.exports(scope.firm_id):
            self.storage.delete_prefix(folder(self.storage, scope.firm_id, str(export["id"])))
            self.repo.delete_export(scope, export["id"])

    def _delete_files(self, scope: Scope) -> None:
        while ids := self.repo.files(scope, FILES_PER_BATCH):
            for file_id in ids:
                prefix = self.storage.firm_file_prefix(scope.firm_id, file_id)
                remove = partial(self.storage.delete_prefix, prefix)
                self.repo.delete_file(scope, file_id, remove)

    # messages ----------------------------------------------------------------------------------
    def _base(self, scope: Scope, now: datetime) -> dict[str, Any]:
        return {
            "eventId": str(uuid.uuid4()),
            "occurredAt": _stamp(now),
            "firmId": scope.firm_id,
            "requestId": str(scope.request_id),
            "clientId": scope.client_id,
            "service": SERVICE,
        }

    def answer(self, scope: Scope, round_no: int, reasons: list[str]) -> dict[str, Any]:
        return {**self._base(scope, datetime.now(UTC)), "round": round_no, "reasons": reasons}

    def _confirmation(
        self, scope: Scope, kept: list[dict[str, Any]], now: datetime
    ) -> dict[str, Any]:
        run = self.repo.find(scope.request_id)
        deleted = dict(run["deleted"]) if run else {}
        return {**self._base(scope, now), "deleted": deleted, "kept": kept}


def _scope(run: dict[str, Any]) -> Scope:
    client = run["client_id"]
    return Scope(run["request_id"], str(run["firm_id"]), str(client) if client else None)
