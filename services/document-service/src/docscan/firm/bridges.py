"""Bookkeeping bridges, phase 2 (AF41, flag ``firm.bookkeeping_bridges``, needs ``firm.files``).

- **Statement export**: an imported bank statement (``firm.bank_import``) as the neutral CSV
  ``taxfiller.bank-statement.v1``, under the same decision as reading the file (``client.read``).
- **Documents index**: a client's firm files as ``taxfiller.file-index.v1``, under the decision on
  the client (``client.read``, restricted clients included).
- **SAF-T readiness**: which NRA SAF-T phase applies to an entity and its first monthly period,
  from the roll-out table of the country (``docscan.saft``, data per edition year). No service holds
  the size class or the figures the test needs, so they come in the request; nothing is stored.

Members only: a portal contact gets 404, like the statement itself. Every decision leaves a decision
record (``audit.decision.v1`` with ``firmId`` and ``clientId``). Logs carry ids and counts only.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any, Protocol

from docscan.flags import FIRM_BOOKKEEPING_BRIDGES, FlagClient
from docscan.logs import ctx
from docscan.models.principal import Principal
from docscan.saft import EntityFacts, assess, load_table
from docscan.schemas.problems import ProblemError, not_found

from .access import READ, FileAccess, is_contact
from .bridges_csv import index_csv, statement_csv
from .bridges_repository import BridgeRepository

log = logging.getLogger("docscan.firm.bridges")
INDEX_LIMIT = 10_000
CLIENT_TYPE = "client"


class StatementReading(Protocol):
    def get(self, principal: Principal, file_id: str) -> dict[str, Any]: ...


def _today() -> date:
    return datetime.now(UTC).date()


class BridgeService:
    def __init__(
        self,
        country: str,
        repo: BridgeRepository,
        deps: tuple[FileAccess, FlagClient, StatementReading | None],
        today: Callable[[], date] = _today,
    ):
        self.country, self.repo, self._today = country, repo, today
        self.access, self.flags, self.statements = deps

    def _member_firm(self, principal: Principal) -> str:
        """The caller's firm when ``firm.files`` and this flag are on for it and the caller is a
        member; otherwise 404, as if the route were not there."""
        firm = self.access.firm_of(principal)
        if not self.flags.enabled(FIRM_BOOKKEEPING_BRIDGES, firm) or is_contact(principal):
            raise not_found("not_found")
        return firm

    # ---------------------------------------------------------------- statement export
    def statement_export(self, principal: Principal, file_id: str, delimiter: str) -> str:
        """The CSV of the statement; 404 where ``GET /v1/files/{id}/statement`` is 404."""
        self._member_firm(principal)
        if self.statements is None:
            raise not_found("not_found")
        statement = self.statements.get(principal, file_id)  # decides and records (client.read)
        log.info(
            "bank statement exported",
            extra=ctx(fileId=file_id, statements=len(statement["statements"])),
        )
        return statement_csv(statement, delimiter)

    # ---------------------------------------------------------------- documents index
    def files_index(
        self, principal: Principal, client: str, filters: dict[str, Any], delimiter: str
    ) -> str:
        """The client's documents index (``entity`` and ``year`` filters optional); 422
        ``index_too_large`` past ``INDEX_LIMIT`` rows (narrow it by year or entity)."""
        firm = self._member_firm(principal)
        self.access.require(principal, READ, {"client": client, "entity": filters.get("entity")})
        rows = self.repo.index_rows(firm, client, filters, INDEX_LIMIT + 1)
        if len(rows) > INDEX_LIMIT:
            raise ProblemError(422, "index_too_large", "Narrow the index by year or entity")
        log.info("documents index exported", extra=ctx(clientId=client, files=len(rows)))
        return index_csv(rows, delimiter)

    # ---------------------------------------------------------------- SAF-T readiness
    def saft_readiness(self, principal: Principal, request: dict[str, Any]) -> dict[str, Any]:
        """The phase and first period for the facts in ``request`` (``clientId``, ``sizeClass``,
        ``vatRegistered``, ``netSalesRevenue``, ``taxesAndContributions``, ``currency``, ``asOf``).
        422 ``saft_table_missing`` when the country has no table for that year, 422
        ``currency_mismatch`` when the amounts are not in the table's currency."""
        self._member_firm(principal)
        client = request["clientId"]
        self.access.require_permission(
            principal, "client.read", {"type": CLIENT_TYPE, "id": client, "client": client}
        )
        on = request.get("asOf") or self._today()
        table = load_table(self.country, on)
        if table is None:
            raise ProblemError(422, "saft_table_missing", "No SAF-T table for that year")
        amounts = {k: Decimal(request[k]) for k in ("netSalesRevenue", "taxesAndContributions")
                   if request.get(k) is not None}  # fmt: skip
        if amounts and request.get("currency") != table.currency:
            raise ProblemError(422, "currency_mismatch", f"Amounts are in {table.currency}")
        facts = EntityFacts(request["sizeClass"], request.get("vatRegistered"), amounts)
        result = assess(table, facts)
        log.info("saft readiness checked", extra=ctx(clientId=client, status=result["status"]))
        return {"clientId": client, "entityId": request.get("entityId"), "asOf": on.isoformat(),
                **result}  # fmt: skip
