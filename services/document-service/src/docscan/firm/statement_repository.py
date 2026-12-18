"""The imported bank statement of a firm file in PostgreSQL (AF41, migration 0008). Same firm
binding as the files (``FirmDatabase``): every query filters by ``firm_id`` and the forced
row-level security is the second line of defence."""

from __future__ import annotations

import uuid
from typing import Any

from psycopg.types.json import Jsonb

from docscan.bankstatement import StatementFile

from .repository import FirmDatabase


class StatementRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    def save(self, firm_id: str, file_id: uuid.UUID, parsed: StatementFile, version: str) -> None:
        """Keeps the statement of the file (a second import of the same file replaces it)."""
        first = parsed.statements[0]
        values = (
            firm_id, file_id, parsed.format, version, first.iban, first.currency,
            min(s.period_from for s in parsed.statements),
            max(s.period_to for s in parsed.statements), parsed.transaction_count,
            Jsonb(parsed.to_json()),
        )  # fmt: skip
        with self.fdb.bound(firm_id) as c:
            c.execute(
                "insert into bank_statement (firm_id, file_id, format, parser_version, iban, "
                "currency, period_from, period_to, transactions, statement) "
                "values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) on conflict (file_id) do update set "
                "format = excluded.format, parser_version = excluded.parser_version, "
                "iban = excluded.iban, currency = excluded.currency, "
                "period_from = excluded.period_from, period_to = excluded.period_to, "
                "transactions = excluded.transactions, statement = excluded.statement, "
                "imported_at = now()",
                values,
            )

    def get(self, firm_id: str, file_id: uuid.UUID) -> dict[str, Any] | None:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select file_id, format, iban, currency, period_from, period_to, transactions, "
                "statement, imported_at from bank_statement where firm_id = %s and file_id = %s",
                (firm_id, file_id),
            ).fetchone()
