"""Account mappings and journal imports in PostgreSQL (AF41, migration 0015). Same firm binding
as the files (``FirmDatabase``): every query filters by ``firm_id`` and the forced row-level
security is the second line of defence. Amounts go in and come out as ``Decimal`` (NUMERIC
columns)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

import psycopg
from psycopg import sql

from docscan.repositories.db import one

from .journal_csv import JournalFile
from .journal_model import ImportHead, MappingKey
from .repository import FirmDatabase

IMPORT_COLUMNS = sql.SQL(
    "id, firm_id, client_id, entity_id, status, layout, sha256, size, line_count, currency, total, "
    "date_from, date_to, account_count, unmapped, mapping_version, created_by, created_at, "
    "expires_at, confirmed_by, confirmed_at"
)
LINE_COLUMNS = sql.SQL(
    "line_no, file_row, entry_date, document_number, debit_account, credit_account, "
    "debit_target, credit_target, amount, currency, counterparty_eik, description"
)
CONFIRM = sql.SQL(
    "update journal_import set status = 'confirmed', confirmed_by = %s, confirmed_at = %s, "
    "expires_at = null where firm_id = %s and id = %s and status = 'preview' and expires_at > %s "
    "returning {}"
).format(IMPORT_COLUMNS)
LIVE = sql.SQL("(status = 'confirmed' or expires_at > %s)")  # an expired preview is gone for all
INSERT_IMPORT = sql.SQL(
    "insert into journal_import (id, firm_id, client_id, entity_key, entity_id, status, layout, "
    "sha256, size, line_count, currency, total, date_from, date_to, account_count, unmapped, "
    "mapping_version, created_by, created_at, expires_at) values (%(id)s, %(firm_id)s, "
    "%(client_id)s, %(entity_key)s, %(entity_id)s, 'preview', %(layout)s, %(sha256)s, %(size)s, "
    "%(line_count)s, %(currency)s, %(total)s, %(date_from)s, %(date_to)s, %(account_count)s, "
    "%(unmapped)s, %(mapping_version)s, %(created_by)s, %(created_at)s, %(expires_at)s) "
    "returning {}"
).format(IMPORT_COLUMNS)


class DuplicateImportError(Exception):
    """The same file is already confirmed for the client group and entity."""


class AccountMappingRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    def get(self, key: MappingKey) -> dict[str, Any] | None:
        """The mapping head with its rows (``rows``, sorted by source account), or None."""
        with self.fdb.bound(key.firm) as c:
            head = c.execute(
                "select client_id, entity_id, version, row_count, updated_by, updated_at "
                "from account_mapping where firm_id = %s and client_id = %s and entity_key = %s",
                (key.firm, key.client, key.entity_key),
            ).fetchone()
            if head is None:
                return None
            rows = c.execute(
                "select source_account, target_account, label from account_mapping_row "
                "where firm_id = %s and client_id = %s and entity_key = %s order by source_account",
                (key.firm, key.client, key.entity_key),
            ).fetchall()
        return {**head, "rows": rows}

    def replace(
        self, key: MappingKey, rows: list[dict[str, Any]], expected: int | None, actor: str
    ) -> int | None:
        """Replaces every row as a whole: creates version 1 when ``expected`` is None and there is
        no mapping, else moves ``expected`` to the next version. None when the version is stale."""
        with self.fdb.bound(key.firm) as c:
            version = self._bump(c, key, (expected, len(rows), actor))
            if version is None:
                return None
            c.execute(
                "delete from account_mapping_row where firm_id = %s and client_id = %s "
                "and entity_key = %s",
                (key.firm, key.client, key.entity_key),
            )
            c.cursor().executemany(
                "insert into account_mapping_row (firm_id, client_id, entity_key, source_account, "
                "target_account, label) values (%s, %s, %s, %s, %s, %s)",
                [(key.firm, key.client, key.entity_key, r["source"], r["target"], r["label"])
                 for r in rows],
            )  # fmt: skip
        return version

    @staticmethod
    def _bump(
        c: psycopg.Connection[Any], key: MappingKey, change: tuple[int | None, int, str]
    ) -> int | None:
        expected, count, actor = change
        if expected is None:
            row = c.execute(
                "insert into account_mapping (firm_id, client_id, entity_key, entity_id, version, "
                "row_count, updated_by, updated_at) values (%s, %s, %s, %s, 1, %s, %s, now()) "
                "on conflict do nothing returning version",
                (key.firm, key.client, key.entity_key, key.entity, count, actor),
            ).fetchone()
        else:
            row = c.execute(
                "update account_mapping set version = version + 1, row_count = %s, "
                "updated_by = %s, updated_at = now() where firm_id = %s and client_id = %s "
                "and entity_key = %s and version = %s returning version",
                (count, actor, key.firm, key.client, key.entity_key, expected),
            ).fetchone()
        return int(row["version"]) if row is not None else None


class JournalImportRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    def insert_preview(self, head: ImportHead, parsed: JournalFile) -> dict[str, Any]:
        """The preview row and its lines (source accounts only), in one transaction."""
        key = head.key
        values = {
            "id": head.id, "firm_id": key.firm, "client_id": key.client,
            "entity_key": key.entity_key, "entity_id": key.entity, "sha256": parsed.sha256,
            "size": parsed.size, "line_count": len(parsed.lines), "currency": parsed.currency,
            "total": parsed.total, "date_from": parsed.date_from, "date_to": parsed.date_to,
            "account_count": len(parsed.source_accounts()), "unmapped": head.unmapped,
            "mapping_version": head.mapping_version, "created_by": head.actor,
            "created_at": head.at, "expires_at": head.expires_at, "layout": head.layout,
        }  # fmt: skip
        with self.fdb.bound(key.firm) as c:
            row = c.execute(INSERT_IMPORT, values).fetchone()
            c.cursor().executemany(
                "insert into journal_import_line (firm_id, import_id, line_no, file_row, "
                "entry_date, document_number, debit_account, credit_account, amount, currency, "
                "counterparty_eik, description) "
                "values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                [(key.firm, head.id, n, ln.row, ln.entry_date, ln.document_number,
                  ln.debit_account, ln.credit_account, ln.amount, ln.currency,
                  ln.counterparty_eik, ln.description)
                 for n, ln in enumerate(parsed.lines, start=1)],
            )  # fmt: skip
        return one(row)

    def confirmed_file(self, key: MappingKey, sha256: str) -> bool:
        """Whether this file is already confirmed for the client group and entity."""
        with self.fdb.bound(key.firm) as c:
            row = c.execute(
                "select 1 from journal_import where firm_id = %s and client_id = %s "
                "and entity_key = %s and sha256 = %s and status = 'confirmed'",
                (key.firm, key.client, key.entity_key, sha256),
            ).fetchone()
        return row is not None

    def get(self, firm_id: str, import_id: uuid.UUID, now: datetime) -> dict[str, Any] | None:
        with self.fdb.bound(firm_id) as c:
            statement = sql.SQL(
                "select {} from journal_import where firm_id = %s and id = %s and {}"
            ).format(IMPORT_COLUMNS, LIVE)
            return c.execute(statement, (firm_id, import_id, now)).fetchone()

    def page(
        self, key: MappingKey, after: tuple[datetime, str] | None, limit: int, now: datetime
    ) -> list[dict[str, Any]]:
        """Imports of the client group and entity, newest first, ``limit`` after the keyset."""
        where = [sql.SQL("firm_id = %s and client_id = %s and entity_key = %s"), LIVE]
        args: list[Any] = [key.firm, key.client, key.entity_key, now]
        if after is not None:
            where.append(sql.SQL("(created_at, id) < (%s, %s)"))
            args += [after[0], uuid.UUID(after[1])]
        statement = sql.SQL(
            "select {} from journal_import where {} order by created_at desc, id desc limit %s"
        ).format(IMPORT_COLUMNS, sql.SQL(" and ").join(where))
        with self.fdb.bound(key.firm) as c:
            return c.execute(statement, [*args, limit]).fetchall()

    def lines(
        self, firm_id: str, import_id: uuid.UUID, after: int, limit: int
    ) -> list[dict[str, Any]]:
        statement = sql.SQL(
            "select {} from journal_import_line where firm_id = %s and import_id = %s "
            "and line_no > %s order by line_no limit %s"
        ).format(LINE_COLUMNS)
        with self.fdb.bound(firm_id) as c:
            return c.execute(statement, (firm_id, import_id, after, limit)).fetchall()

    def confirm(
        self, firm_id: str, import_id: uuid.UUID, targets: dict[str, str], who: tuple[str, datetime]
    ) -> dict[str, Any] | None:
        """Moves the preview to ``confirmed`` and maps every line, in one transaction. None when
        it is no longer a live preview; ``DuplicateImportError`` when the file was confirmed
        meanwhile."""
        actor, at = who
        try:
            with self.fdb.bound(firm_id) as c:
                row = c.execute(CONFIRM, (actor, at, firm_id, import_id, at)).fetchone()
                if row is not None:
                    _map_lines(c, firm_id, import_id, targets)
        except psycopg.errors.UniqueViolation:
            raise DuplicateImportError from None
        return dict(row) if row is not None else None

    def accounts(self, firm_id: str, import_id: uuid.UUID) -> set[str]:
        """Every account the lines of the import name (debit and credit)."""
        with self.fdb.bound(firm_id) as c:
            rows = c.execute(
                "select debit_account as a from journal_import_line where firm_id = %s "
                "and import_id = %s union select credit_account from journal_import_line "
                "where firm_id = %s and import_id = %s",
                (firm_id, import_id, firm_id, import_id),
            ).fetchall()
        return {r["a"] for r in rows}

    def delete_preview(self, firm_id: str, import_id: uuid.UUID, now: datetime) -> bool:
        """Deletes a live preview (its lines go with it); False for anything else."""
        with self.fdb.bound(firm_id) as c:
            gone = c.execute(
                "delete from journal_import where firm_id = %s and id = %s "
                "and status = 'preview' and expires_at > %s",
                (firm_id, import_id, now),
            )
            return gone.rowcount == 1

    # the worker side ---------------------------------------------------------------------------
    def expired(self, now: datetime, limit: int) -> list[dict[str, Any]]:
        """Firm and id of previews past ``expires_at``: the one read without a bound firm."""
        with self.fdb.db.pool.connection() as c, c.transaction():
            c.execute("select set_config('app.sweep', 'journal_preview', true)")
            return c.execute(
                "select firm_id, id from journal_import where status = 'preview' "
                "and expires_at <= %s order by expires_at limit %s",
                (now, limit),
            ).fetchall()

    def delete_expired(self, firm_id: str, import_id: uuid.UUID, now: datetime) -> bool:
        with self.fdb.bound(firm_id) as c:
            gone = c.execute(
                "delete from journal_import where firm_id = %s and id = %s "
                "and status = 'preview' and expires_at <= %s",
                (firm_id, import_id, now),
            )
            return gone.rowcount == 1


def erase_entity_journal(c: psycopg.Connection[Any], scope: tuple[str, str, str]) -> dict[str, int]:
    """AF28: deletes one entity's journal imports (previews and confirmed) with their lines and its
    account mapping, on the caller's connection, so it runs in the caller's transaction (the
    erasure run). Deleting is never blocked: the triggers refuse updates only. Counts only."""
    firm_id, client_id, entity_key = scope
    where = (firm_id, client_id, entity_key)
    lines = c.execute(
        "delete from journal_import_line l using journal_import i where l.firm_id = %s "
        "and i.firm_id = l.firm_id and i.id = l.import_id and i.client_id = %s "
        "and i.entity_key = %s",
        where,
    ).rowcount
    imports = c.execute(
        "delete from journal_import where firm_id = %s and client_id = %s and entity_key = %s",
        where,
    ).rowcount
    c.execute(
        "delete from account_mapping_row where firm_id = %s and client_id = %s and entity_key = %s",
        where,
    )
    mappings = c.execute(
        "delete from account_mapping where firm_id = %s and client_id = %s and entity_key = %s",
        where,
    ).rowcount
    return {"journalImports": imports, "journalLines": lines, "accountMappings": mappings}


def _map_lines(
    c: psycopg.Connection[Any], firm_id: str, import_id: uuid.UUID, targets: dict[str, str]
) -> None:
    """Writes the mapped accounts on every line of the import, one statement per account pair."""
    pairs = c.execute(
        "select distinct debit_account, credit_account from journal_import_line "
        "where firm_id = %s and import_id = %s",
        (firm_id, import_id),
    ).fetchall()
    c.cursor().executemany(
        "update journal_import_line set debit_target = %s, credit_target = %s "
        "where firm_id = %s and import_id = %s and debit_account = %s and credit_account = %s",
        [(targets[p["debit_account"]], targets[p["credit_account"]], firm_id, import_id,
          p["debit_account"], p["credit_account"]) for p in pairs],
    )  # fmt: skip
