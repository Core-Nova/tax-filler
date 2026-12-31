"""Rows of the deletion of a firm or a client group (V48): the mark (``scope_erasure``), what stands
against a deletion, and the deletes, each in a transaction bound to the firm."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any, LiteralString

from psycopg import Connection, errors, sql
from psycopg.rows import DictRow
from psycopg.types.json import Jsonb

from .repository import FirmDatabase

SQL_STATE = "TFERA"
OF_FIRM: LiteralString = "firm_id = %(firm)s"
OF_CLIENT: LiteralString = "firm_id = %(firm)s and client_id = %(client)s::uuid"
# evidence of an AML file that compliance-service has not let go of (model.on_hold)
HELD: LiteralString = "(confidential_reason = 'aml_evidence' and aml_released_at is null)"
# coalesce: a file without a reason is not held, and "not null" would hide it
FREE: LiteralString = "not coalesce(" + HELD + ", false)"


@dataclass(frozen=True)
class Scope:
    request_id: uuid.UUID
    firm_id: str
    client_id: str | None

    @property
    def params(self) -> dict[str, Any]:
        return {"firm": self.firm_id, "client": self.client_id}


@dataclass(frozen=True)
class Rule:
    """What a deletion does with a table: the rows of a firm and of a client group (None: none)."""

    of_firm: LiteralString | None
    of_client: LiteralString | None
    why: str = ""


# In the order they are deleted; the projections that decide who sees what come last. The files
# go first and one by one, with their objects (``delete_file``), and so do the exports.
RULES: dict[str, Rule] = {
    "journal_import_line": Rule(
        OF_FIRM,
        "firm_id = %(firm)s and import_id in (select id from journal_import "
        "where firm_id = %(firm)s and client_id = %(client)s::uuid)",
    ),
    "record_activity": Rule(
        "firm_id = %(firm)s and record_id not in "
        "(select id from firm_file where firm_id = %(firm)s)",
        "firm_id = %(firm)s and record_id in (select id from journal_import "
        "where firm_id = %(firm)s and client_id = %(client)s::uuid)",
    ),
    "journal_import": Rule(OF_FIRM, OF_CLIENT),
    "account_mapping_row": Rule(OF_FIRM, OF_CLIENT),
    "account_mapping": Rule(OF_FIRM, OF_CLIENT),
    "idempotency_key": Rule(
        "firm_id = %(firm)s and created_at < %(before)s",
        "firm_id = %(firm)s and created_at < %(before)s",
        "stored answers name no client group: all from before the deletion go",
    ),
    "sort_keyword": Rule(OF_FIRM, None, "goes with the file it was learned from (delete_file)"),
    "sort_example": Rule(OF_FIRM, None, "goes with its file (delete_file)"),
    "file_visit": Rule(OF_FIRM, OF_CLIENT),
    "entity_erasure": Rule(OF_FIRM, OF_CLIENT),
    "entity_retention": Rule(OF_FIRM, OF_CLIENT),
    "projection_time": Rule(
        OF_FIRM,
        "firm_id = %(firm)s and (key = %(client)s::text or key in "
        "(select access_id::text from portal_access "
        "where firm_id = %(firm)s and client_id = %(client)s::uuid))",
    ),
    "portal_access": Rule(OF_FIRM, OF_CLIENT),
    "client_access": Rule(OF_FIRM, OF_CLIENT),
    "member_status": Rule(OF_FIRM, None, "the firm's members, no client group in it"),
}
WITH_THEIR_FILE = ("firm_file_version", "bank_statement")
WITH_THEIR_EXPORT = ("firm_export_client",)
BY_HAND = ("firm_file", "firm_export")
STAYS = {
    "scope_erasure": "the record of the deletion itself; keeps late events out",
    "alembic_version": "the version of the schema",
    "document": "a taxpayer's document: it goes with the account or with its return (case.deleted)",
    "extraction": "goes with the taxpayer's document",
    "extraction_version": "goes with the taxpayer's document",
    "taxpayer_data_key": "a taxpayer's key: it goes with the account",
}


def refused(error: BaseException) -> bool:
    """Whether the database refused a row of a deleted firm or client group."""
    return isinstance(error, errors.Error) and error.sqlstate == SQL_STATE


def firm_is_gone(c: Connection[DictRow], firm_id: str) -> bool:
    row = c.execute(
        "select 1 from scope_erasure where firm_id = %s and client_id is null", (firm_id,)
    ).fetchone()
    return row is not None


class ScopeErasureRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    # ---------------------------------------------------------------- the mark
    def find(self, request_id: uuid.UUID) -> dict[str, Any] | None:
        with self.fdb.db.pool.connection() as c:
            return c.execute(
                "select * from scope_erasure where request_id = %s", (request_id,)
            ).fetchone()

    def record(
        self, scope: Scope, moments: tuple[datetime, datetime], check: Callable[[Any], list[str]]
    ) -> list[str]:
        """Sets the mark under the lock of the firm, unless ``check`` finds something against it,
        which is then the answer. ``moments``: now, and when the deleting may begin."""
        with self.fdb.bound(scope.firm_id) as c:
            c.execute(
                "select pg_advisory_xact_lock(hashtextextended('erasure:' || %s, 0))",
                (scope.firm_id,),
            )
            reasons = check(c)
            if not reasons:
                c.execute(
                    """insert into scope_erasure
                         (request_id, firm_id, client_id, recorded_at, next_attempt_at)
                       values (%s, %s, %s, %s, %s) on conflict do nothing""",
                    (scope.request_id, scope.firm_id, scope.client_id, *moments),
                )
        return reasons

    def reasons(self, scope: Scope) -> dict[str, bool]:
        with self.fdb.bound(scope.firm_id) as c:
            return self.reasons_in(c, scope)

    @staticmethod
    def reasons_in(c: Connection[DictRow], scope: Scope) -> dict[str, bool]:
        """``legal_hold``: a partner holds an entity; ``held``: a file is AML evidence."""
        where = OF_CLIENT if scope.client_id else OF_FIRM
        row = c.execute(
            sql.SQL(
                "select exists (select 1 from entity_retention where {w} and legal_hold) as hold, "
                "exists (select 1 from firm_file where {w} and {held}) as held"
            ).format(w=sql.SQL(where), held=sql.SQL(HELD)),
            scope.params,
        ).fetchone()
        return {"legal_hold": bool(row and row["hold"]), "held": bool(row and row["held"])}

    @staticmethod
    def client_files_in(c: Connection[DictRow], scope: Scope) -> list[dict[str, Any]]:
        """Entity, kind and year of a client group's files, for the retention rules."""
        return c.execute(
            sql.SQL(
                "select f.kind, f.year, r.closed_on, r.keep_years, r.legal_hold from firm_file f "
                "left join entity_retention r on r.firm_id = f.firm_id "
                "and r.entity_id = f.entity_id "
                "where f.firm_id = %(firm)s and f.client_id = %(client)s::uuid "
                "and f.erased_at is null"
            ),
            scope.params,
        ).fetchall()

    def claim(self, now: datetime, lease_until: datetime) -> dict[str, Any] | None:
        """The next deletion that is due: one to do, or a finished one whose kept files are looked
        at again. Taken until ``lease_until``, so another replica leaves it alone."""
        with self.fdb.db.pool.connection() as c:
            return c.execute(
                """update scope_erasure
                      set next_attempt_at = %s,
                          attempts = attempts + (completed_at is null)::int
                    where request_id = (
                       select request_id from scope_erasure
                        where next_attempt_at <= %s
                          and (completed_at is null or kept <> '[]'::jsonb)
                        order by completed_at nulls first, recorded_at, request_id
                        limit 1 for update skip locked)
                   returning *""",
                (lease_until, now),
            ).fetchone()

    def postpone(self, request_id: uuid.UUID, at: datetime, error: str | None) -> None:
        with self.fdb.db.pool.connection() as c:
            c.execute(
                "update scope_erasure set next_attempt_at = %s, last_error = %s "
                "where request_id = %s",
                (at, error, request_id),
            )

    def finish(
        self, request_id: uuid.UUID, kept: list[dict[str, Any]], moments: tuple[datetime, datetime]
    ) -> None:
        """``moments``: now, and when the kept files are looked at again."""
        now, again = moments
        with self.fdb.db.pool.connection() as c:
            c.execute(
                """update scope_erasure
                      set completed_at = coalesce(completed_at, %s), kept = %s,
                          next_attempt_at = %s, last_error = null
                    where request_id = %s""",
                (now, Jsonb(kept), again, request_id),
            )

    # ---------------------------------------------------------------- the deletes
    def _count(self, c: Connection[DictRow], scope: Scope, what: str, rows: int) -> None:
        if rows:
            c.execute(
                """update scope_erasure set deleted = jsonb_set(deleted, array[%(what)s],
                     to_jsonb(coalesce((deleted ->> %(what)s)::bigint, 0) + %(rows)s))
                   where request_id = %(request)s""",
                {"what": what, "rows": rows, "request": scope.request_id},
            )

    def files(self, scope: Scope, limit: int) -> list[uuid.UUID]:
        """Files of the scope that nothing holds."""
        where = OF_CLIENT if scope.client_id else OF_FIRM
        with self.fdb.bound(scope.firm_id) as c:
            rows = c.execute(
                sql.SQL("select id from firm_file where {} and {} order by id limit {}").format(
                    sql.SQL(where), sql.SQL(FREE), sql.Literal(limit)
                ),
                scope.params,
            ).fetchall()
        return [r["id"] for r in rows]

    def delete_file(
        self, scope: Scope, file_id: uuid.UUID, remove_objects: Callable[[], int]
    ) -> None:
        """The stored objects, then the row with everything of it, while the row is locked. When the
        objects cannot be deleted the row stays as it was."""
        firm = scope.firm_id
        with self.fdb.bound(firm) as c:
            row = c.execute(
                sql.SQL("select id from firm_file where firm_id = %s and id = %s and {} "
                        "for update").format(sql.SQL(FREE)),
                (firm, file_id),
            ).fetchone()  # fmt: skip
            if row is None:
                return
            objects = remove_objects()
            c.execute(
                """delete from sort_keyword where firm_id = %s and example_id in
                     (select id from sort_example where firm_id = %s and file_id = %s)""",
                (firm, firm, file_id),
            )
            c.execute(
                "delete from sort_example where firm_id = %s and file_id = %s", (firm, file_id)
            )
            c.execute(
                "delete from record_activity where firm_id = %s and record_id = %s", (firm, file_id)
            )
            c.execute("delete from firm_file where firm_id = %s and id = %s", (firm, file_id))
            self._count(c, scope, "firm_file", 1)
            self._count(c, scope, "stored_object", objects)

    def exports(self, firm_id: str) -> list[dict[str, Any]]:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select id, status from firm_export where firm_id = %s", (firm_id,)
            ).fetchall()

    def delete_export(self, scope: Scope, export_id: uuid.UUID) -> None:
        with self.fdb.bound(scope.firm_id) as c:
            rows = c.execute(
                "delete from firm_export where firm_id = %s and id = %s", (scope.firm_id, export_id)
            ).rowcount
            self._count(c, scope, "firm_export", rows)

    def delete_rows(self, scope: Scope, table: str, before: datetime, limit: int) -> int:
        """At most ``limit`` rows of one table of :data:`RULES`; returns how many."""
        condition = self._condition(scope, table)
        if condition is None:
            return 0
        statement = sql.SQL(
            "delete from {t} where ctid = any (array(select ctid from {t} where {w} limit {n}))"
        ).format(t=sql.Identifier(table), w=sql.SQL(condition), n=sql.Literal(limit))
        with self.fdb.bound(scope.firm_id) as c:
            rows = c.execute(statement, {**scope.params, "before": before}).rowcount
            self._count(c, scope, table, rows)
        return rows

    def left(self, scope: Scope, before: datetime) -> list[str]:
        """The tables that still hold something of the scope."""
        found = [t for t in RULES if self._remains(scope, t, before)]
        return [*found, "firm_file"] if self.files(scope, 1) else found

    def _remains(self, scope: Scope, table: str, before: datetime) -> bool:
        condition = self._condition(scope, table)
        if condition is None:
            return False
        query = sql.SQL("select 1 from {} where {} limit 1").format(
            sql.Identifier(table), sql.SQL(condition)
        )
        with self.fdb.bound(scope.firm_id) as c:
            return c.execute(query, {**scope.params, "before": before}).fetchone() is not None

    def held(self, scope: Scope) -> int:
        with self.fdb.bound(scope.firm_id) as c:
            row = c.execute(
                sql.SQL("select count(*) as n from firm_file where firm_id = %s and {}").format(
                    sql.SQL(HELD)
                ),
                (scope.firm_id,),
            ).fetchone()
        return int(row["n"]) if row and scope.client_id is None else 0

    @staticmethod
    def _condition(scope: Scope, table: str) -> LiteralString | None:
        rule = RULES[table]
        return rule.of_client if scope.client_id else rule.of_firm
