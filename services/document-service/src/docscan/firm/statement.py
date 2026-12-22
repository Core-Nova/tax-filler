"""Bank statement import use cases (AF41, flag ``firm.bank_import``, needs ``firm.files``).

A firm file of kind ``bank_statements`` may be a camt.053 (XML) or MT940 (text) file instead of a
PDF. At ``complete`` the bytes are parsed by the deterministic parsers of
``docscan.bankstatement`` into one reconciled model and kept (``bank_statement``); a file that does
not parse, or whose balances do not add up, is rejected with the reason code.
``GET /v1/files/{id}/statement`` serves the model to the firm's members. Events carry ids, a
format name, counts and a reason code, never content.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Any, Protocol

from docscan.bankstatement import (
    FORMAT_CAMT052,
    PARSER_VERSION,
    StatementError,
    StatementFile,
    parse_statement,
)
from docscan.clients.bus import Bus
from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.flags import FIRM_BANK_IMPORT, FlagClient
from docscan.logs import ctx
from docscan.models.principal import Principal
from docscan.schemas.problems import not_found

from .access import FileAccess, is_contact
from .statement_repository import StatementRepository

log = logging.getLogger("docscan.firm.statement")
EVENT_NAMESPACE = uuid.UUID("a3b0f5c2-1d7e-4f8b-9a64-5c2e8d1b7f30")
STATEMENT_KIND = "bank_statements"


class FileReading(Protocol):
    def get(self, principal: Principal, file_id: str) -> dict[str, Any]: ...


def _now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


class StatementService:
    def __init__(
        self,
        settings: Settings,
        repo: StatementRepository,
        access: FileAccess,
        parts: tuple[Storage, FlagClient, Bus | None],
    ):
        self.s, self.repo, self.access = settings, repo, access
        self.storage, self.flags, self.bus = parts
        self.files: FileReading | None = None  # set by the wiring (config)

    def enabled_for(self, firm: str) -> bool:
        return self.flags.enabled(FIRM_BANK_IMPORT, firm)

    # ---------------------------------------------------------------- import
    def import_file(self, row: dict[str, Any]) -> StatementFile:
        """Parses and keeps the statement of a stored file. Blocking: call it in a worker thread.
        Raises ``StatementError`` (the file is refused) or ``ObjectMissingError``."""
        data = self.storage.get(row["storage_key"])
        parsed = parse_statement(data)
        self.repo.save(str(row["firm_id"]), row["id"], parsed, PARSER_VERSION)
        log.info(
            "bank statement imported",
            extra=ctx(
                fileId=str(row["id"]), format=parsed.format, transactions=parsed.transaction_count
            ),
        )
        return parsed

    # ---------------------------------------------------------------- reading
    def get(self, principal: Principal, file_id: str) -> dict[str, Any]:
        """The statement of a file the caller may read; 404 while the flag is off for the firm, for
        a portal contact, for a file that holds no statement or one in the bin."""
        firm = self.access.firm_of(principal)
        if not self.enabled_for(firm) or is_contact(principal) or self.files is None:
            raise not_found("not_found")
        record = self.files.get(principal, file_id)  # decides and records (client.read)
        data = record["data"]
        if data.get("kind") != STATEMENT_KIND or data.get("deletedAt"):
            raise not_found("not_found")
        try:
            file_uuid = uuid.UUID(file_id)
        except ValueError:
            raise not_found("not_found") from None
        found = self.repo.get(firm, file_uuid)
        if found is None:
            raise not_found("not_found")
        return {
            "fileId": file_id,
            "importedAt": found["imported_at"].isoformat().replace("+00:00", "Z"),
            **found["statement"],
        }

    # ---------------------------------------------------------------- events
    def _head(self, row: dict[str, Any], salt: str, actor: str | None) -> dict[str, Any]:
        return {
            "eventId": str(uuid.uuid5(EVENT_NAMESPACE, f"{salt}:{row['id']}")),
            "occurredAt": _now(),
            "firmId": str(row["firm_id"]),
            "documentId": str(row["id"]),
            "clientId": str(row["client_id"]),
            "actorId": actor,
        }

    async def announce_imported(
        self, row: dict[str, Any], parsed: StatementFile, actor: str | None
    ) -> None:
        """An intraday report (camt.052) is stored and served but not announced: its booked entries
        come again in the end-of-day statement, and a consumer of the event (billing's matching)
        would count them twice."""
        if parsed.format == FORMAT_CAMT052:
            return
        payload = {
            **self._head(row, "imported", actor),
            "format": parsed.format,
            "statementCount": len(parsed.statements),
            "transactionCount": parsed.transaction_count,
        }
        await self._publish("statement_imported", payload)

    async def announce_refused(self, row: dict[str, Any], reason: str, actor: str | None) -> None:
        payload = {**self._head(row, f"refused:{reason}", actor), "reason": reason}
        await self._publish("statement_refused", payload)

    async def _publish(self, name: str, payload: dict[str, Any]) -> None:
        """A derived feed: a failed publish is logged (ids only) and never fails the change."""
        if self.bus is None:
            return
        try:
            await self.bus.publish(self.s.event_subject(name), payload, msg_id=payload["eventId"])
        except Exception:
            log.error("could not publish a statement event", extra=ctx(name=name))


__all__ = ["STATEMENT_KIND", "StatementError", "StatementService"]
