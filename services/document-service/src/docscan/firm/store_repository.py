"""The document store in PostgreSQL (AF11): versions of a file, the last-visit markers of members
and the bin the purge sweep reads. Same firm binding as the files (``FirmDatabase``)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from psycopg import Connection, sql
from psycopg.rows import DictRow

from docscan.repositories.db import one

from .model import Activity
from .repository import NIL, FirmDatabase, add_activity, assignments

VERSION_COLUMNS = frozenset(
    {"storage_key", "content_type", "size", "page_count", "revision", "revision_by", "revision_at"}
)


class StoreRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    # ---------------------------------------------------------------- versions
    def versions(self, firm_id: str, file_id: uuid.UUID) -> list[dict[str, Any]]:
        """Replaced versions, newest first (the current one is the file row itself)."""
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from firm_file_version where firm_id = %s and file_id = %s "
                "and status = 'replaced' order by number desc",
                (firm_id, file_id),
            ).fetchall()

    def version(self, firm_id: str, file_id: uuid.UUID, number: int) -> dict[str, Any] | None:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from firm_file_version where firm_id = %s and file_id = %s "
                "and number = %s",
                (firm_id, file_id, number),
            ).fetchone()

    def pending(self, firm_id: str, file_id: uuid.UUID) -> dict[str, Any] | None:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from firm_file_version where firm_id = %s and file_id = %s "
                "and status = 'uploading'",
                (firm_id, file_id),
            ).fetchone()

    def start_version(self, firm_id: str, row: dict[str, Any]) -> dict[str, Any]:
        """The version being uploaded (a second one replaces the first attempt's declaration)."""
        with self.fdb.bound(firm_id) as c:
            c.execute(
                "delete from firm_file_version where firm_id = %s and file_id = %s "
                "and status in ('uploading', 'rejected')",
                (firm_id, row["file_id"]),
            )
            created = c.execute(
                """insert into firm_file_version (firm_id, file_id, number, status, name,
                   content_type, size, storage_key, uploaded_by)
                   values (%(firm_id)s, %(file_id)s, %(number)s, 'uploading', %(name)s,
                   %(content_type)s, %(size)s, %(storage_key)s, %(uploaded_by)s) returning *""",
                {**row, "firm_id": firm_id},
            ).fetchone()
        return one(created)

    def reject_version(self, firm_id: str, file_id: uuid.UUID, number: int) -> None:
        with self.fdb.bound(firm_id) as c:
            c.execute(
                "update firm_file_version set status = 'rejected' where firm_id = %s "
                "and file_id = %s and number = %s and status = 'uploading'",
                (firm_id, file_id, number),
            )

    def promote(
        self,
        firm_id: str,
        current: dict[str, Any],
        pending: dict[str, Any],
        changes: dict[str, Any],
        line: Activity,
    ) -> dict[str, Any] | None:
        """One transaction: the file row's own bytes become a replaced version, the pending version
        becomes the file's (compare-and-set on ``version``; None when stale, nothing changed)."""
        statement = sql.SQL(
            "update firm_file set {} where firm_id = %s and id = %s and version = %s returning *"
        ).format(assignments(changes, VERSION_COLUMNS))
        with self.fdb.bound(firm_id) as c:
            row = c.execute(
                statement, [*changes.values(), firm_id, current["id"], current["version"]]
            ).fetchone()
            if row is None:
                return None
            _archive_current(c, firm_id, current)
            c.execute(
                "delete from firm_file_version where firm_id = %s and file_id = %s and number = %s",
                (firm_id, current["id"], pending["number"]),
            )
            add_activity(c, firm_id, current["id"], line)
        return row

    # ---------------------------------------------------------------- last visits
    def visit(
        self, firm_id: str, sub: str, client_id: str, entity_id: str | None
    ) -> tuple[datetime, datetime | None]:
        """Sets the marker; it and the one it replaced (None for a first visit). The database's
        clock, as for ``firm_file.created_at``, which the marker is compared with."""
        with self.fdb.bound(firm_id) as c:
            before = c.execute(
                """select visited_at from file_visit where firm_id = %s and member_sub = %s
                   and client_id = %s and entity_key = coalesce(%s::uuid, %s::uuid)""",
                (firm_id, sub, client_id, entity_id, NIL),
            ).fetchone()
            marker = c.execute(
                """insert into file_visit (firm_id, member_sub, client_id, entity_key, visited_at)
                   values (%s, %s, %s, coalesce(%s::uuid, %s::uuid), now())
                   on conflict (firm_id, member_sub, client_id, entity_key)
                   do update set visited_at = excluded.visited_at
                   returning visited_at""",
                (firm_id, sub, client_id, entity_id, NIL),
            ).fetchone()
        return one(marker)["visited_at"], before["visited_at"] if before else None

    # ---------------------------------------------------------------- evidence, L1-12
    def evidence_marked_again(self, firm_id: str, file_id: uuid.UUID) -> bool:
        """Another AML file takes the file as evidence: the hold is as new, to be confirmed again,
        and a release for deletion no longer counts. No new version, since nothing a member sees
        changes. False: it is gone."""
        with self.fdb.bound(firm_id) as c:
            return bool(
                c.execute(
                    "update firm_file set aml_evidence_at = %s, aml_released_at = null, "
                    "aml_unconfirmed = true "
                    "where firm_id = %s and id = %s and erased_at is null",
                    (datetime.now(UTC), firm_id, file_id),
                ).rowcount
            )

    # ---------------------------------------------------------------- the bin sweep
    def firms_with_expired_bin(self, cutoff: datetime) -> list[str]:
        """Firms with a file in the bin since before ``cutoff``: the one place a query runs
        without a bound firm (``app.sweep = 'bin'`` lets it read binned rows, nothing else)."""
        with self.fdb.db.pool.connection() as c, c.transaction():
            c.execute("select set_config('app.sweep', 'bin', true)")
            rows = c.execute(
                "select distinct firm_id from firm_file where deleted_at is not null "
                "and erased_at is null and deleted_at < %s order by firm_id",
                (cutoff,),
            ).fetchall()
        return [str(r["firm_id"]) for r in rows]

    def expired_bin(self, firm_id: str, cutoff: datetime, limit: int) -> list[dict[str, Any]]:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from firm_file where firm_id = %s and deleted_at is not null "
                "and erased_at is null and deleted_at < %s order by deleted_at, id limit %s",
                (firm_id, cutoff, limit),
            ).fetchall()

    def delete_file(self, firm_id: str, file_id: uuid.UUID) -> bool:
        """The row, its versions (cascade), its statement and its history. Only a file still in the
        bin: a restore that came first wins."""
        with self.fdb.bound(firm_id) as c:
            gone = c.execute(
                "delete from firm_file where firm_id = %s and id = %s and deleted_at is not null",
                (firm_id, file_id),
            ).rowcount
            if gone:
                c.execute(
                    "delete from record_activity where firm_id = %s and record_type = 'file' "
                    "and record_id = %s",
                    (firm_id, file_id),
                )
        return bool(gone)


def _archive_current(c: Connection[DictRow], firm_id: str, current: dict[str, Any]) -> None:
    c.execute(
        """insert into firm_file_version (firm_id, file_id, number, status, name, content_type,
           size, page_count, storage_key, uploaded_by, created_at, replaced_at)
           values (%s, %s, %s, 'replaced', %s, %s, %s, %s, %s, %s, %s, now())""",
        (firm_id, current["id"], current["revision"], current["name"], current["content_type"],
         current["size"], current["page_count"], current["storage_key"],
         current["revision_by"] or current["uploaded_by"],
         current["revision_at"] or current["created_at"]),
    )  # fmt: skip
