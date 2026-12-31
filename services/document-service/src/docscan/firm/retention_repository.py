"""Retention per entity and its erasure runs in PostgreSQL (AF28). Same firm binding as the files
(``FirmDatabase``); every query filters by firm_id and the forced row-level security of 0011 is the
second line of defence."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from typing import Any

from psycopg import Connection
from psycopg.rows import DictRow

from docscan.firmretention import EntityRetention

from .model import on_hold
from .repository import FirmDatabase

RunStep = Callable[[Connection[DictRow]], dict[str, int]]

# what an erased file keeps: its ids, place and dates; nothing a person wrote or the file said
ERASED_NAME = "erased"


def setting_of(row: dict[str, Any] | None) -> EntityRetention | None:
    if row is None:
        return None
    return EntityRetention(row["closed_on"], row["keep_years"], bool(row["legal_hold"]))


class EntityRetentionRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    # ---------------------------------------------------------------- settings
    def of_client(self, firm_id: str, client_id: str) -> list[dict[str, Any]]:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from entity_retention where firm_id = %s and client_id = %s "
                "order by entity_id",
                (firm_id, client_id),
            ).fetchall()

    def get(self, firm_id: str, entity_id: str) -> dict[str, Any] | None:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from entity_retention where firm_id = %s and entity_id = %s",
                (firm_id, entity_id),
            ).fetchone()

    def setting(self, firm_id: str, entity_id: Any) -> EntityRetention | None:
        """For the file views and the bin purge; None for an entity-less file or no setting."""
        return None if entity_id is None else setting_of(self.get(firm_id, str(entity_id)))

    def save(
        self, firm_id: str, row: dict[str, Any], expected: int | None
    ) -> dict[str, Any] | None:
        """Insert, or update compare-and-set on ``version`` (None when stale or when the entity is
        already another client's)."""
        values = {**row, "firm_id": firm_id, "expected": expected}
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                """insert into entity_retention (firm_id, client_id, entity_id, closed_on,
                       keep_years, legal_hold, updated_by)
                   values (%(firm_id)s, %(client_id)s, %(entity_id)s, %(closed_on)s,
                       %(keep_years)s, %(legal_hold)s, %(updated_by)s)
                   on conflict (firm_id, entity_id) do update set
                       closed_on = excluded.closed_on, keep_years = excluded.keep_years,
                       legal_hold = excluded.legal_hold, updated_by = excluded.updated_by,
                       updated_at = now(), version = entity_retention.version + 1
                   where entity_retention.client_id = excluded.client_id
                     and (%(expected)s::int is null or entity_retention.version = %(expected)s)
                   returning *""",
                values,
            ).fetchone()

    # ---------------------------------------------------------------- the entity's files
    def entity_files(self, firm_id: str, client_id: str, entity_id: str) -> list[dict[str, Any]]:
        """Every file of the entity not yet erased (the bin included), with the bytes of its
        other versions and whether a bank statement was read from it."""
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                """select f.id, f.year, f.kind, f.name, f.status, f.size, f.deleted_at,
                          f.confidential_reason, f.aml_released_at,
                          coalesce(v.n, 0) as versions, coalesce(v.bytes, 0) as version_bytes,
                          (s.file_id is not null) as statement
                   from firm_file f
                   left join (select file_id, count(*) n, sum(size) bytes from firm_file_version
                              where firm_id = %s group by file_id) v on v.file_id = f.id
                   left join bank_statement s on s.file_id = f.id and s.firm_id = f.firm_id
                   where f.firm_id = %s and f.client_id = %s and f.entity_id = %s
                     and f.erased_at is null
                   order by f.year, f.kind nulls first, f.id""",
                (firm_id, firm_id, client_id, entity_id),
            ).fetchall()

    def on_hold(self, firm_id: str, file_id: uuid.UUID) -> bool:
        """Read again just before a deletion: a file put on hold since the list was read stays."""
        with self.fdb.bound(firm_id) as c:
            row = c.execute(
                "select confidential_reason, aml_released_at from firm_file "
                "where firm_id = %s and id = %s",
                (firm_id, file_id),
            ).fetchone()
        return row is not None and on_hold(row)

    def erase_file(self, firm_id: str, file_id: uuid.UUID, erasure_id: uuid.UUID) -> bool:
        """One transaction: the row becomes a tombstone (out of every list, its name and note
        blanked, what sorting read cleared), its versions, statement and history go. False when
        another run came first."""
        with self.fdb.bound(firm_id) as c:
            gone = c.execute(
                """update firm_file set erased_at = now(), erasure_id = %s, name = %s,
                       note = null, sort_fields = null, sort_reason = null, shared = false,
                       deleted_at = coalesce(deleted_at, now()), version = version + 1,
                       updated_at = now()
                   where firm_id = %s and id = %s and erased_at is null""",
                (erasure_id, ERASED_NAME, firm_id, file_id),
            ).rowcount
            if gone:
                _drop_dependents(c, firm_id, file_id)
        return bool(gone)

    # ---------------------------------------------------------------- erasure runs
    def add_run(
        self, firm_id: str, run: dict[str, Any], also: RunStep | None = None
    ) -> tuple[dict[str, Any], dict[str, int]]:
        """The run record and, in the same transaction, ``also`` (the erasure of what another
        repository keeps for the entity, given the connection); returns the row and its counts."""
        with self.fdb.bound(firm_id) as c:
            counts = also(c) if also is not None else {}
            row = c.execute(
                """insert into entity_erasure (id, firm_id, client_id, entity_id, actor_id,
                       act_id, at, files, versions, statements, bytes, kept, failed)
                   values (%(id)s, %(firm_id)s, %(client_id)s, %(entity_id)s, %(actor_id)s,
                       %(act_id)s, %(at)s, %(files)s, %(versions)s, %(statements)s, %(bytes)s,
                       %(kept)s, %(failed)s)
                   returning *""",
                {**run, "firm_id": firm_id},
            ).fetchone()
        return dict(row) if row is not None else {}, counts

    def runs(self, firm_id: str, client_id: str, entity_id: str) -> list[dict[str, Any]]:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from entity_erasure where firm_id = %s and client_id = %s "
                "and entity_id = %s order by at desc limit 50",
                (firm_id, client_id, entity_id),
            ).fetchall()


def _drop_dependents(c: Connection[DictRow], firm_id: str, file_id: uuid.UUID) -> None:
    for sql in (
        "delete from firm_file_version where firm_id = %s and file_id = %s",
        "delete from bank_statement where firm_id = %s and file_id = %s",
        "delete from record_activity where firm_id = %s and record_type = 'file' "
        "and record_id = %s",
    ):
        c.execute(sql, (firm_id, file_id))
