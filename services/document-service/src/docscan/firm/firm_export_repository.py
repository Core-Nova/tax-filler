"""The firm-wide export's jobs and the clients each covers (AF27) in PostgreSQL. Every transaction
binds its firm (``FirmDatabase.bound``) and every query still filters by firm_id; the one read
across firms is the worker's ``due`` (``app.sweep = 'firm_export'``, migration 0012), which returns
ids only. Times are bound values from the caller's clock, never the database's."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

import psycopg
from psycopg import sql

from docscan.repositories.db import one

from .repository import FirmDatabase, column_list

JOB_COLUMNS = frozenset(
    {"status", "clients_done", "file_count", "size", "sha256", "failure", "lease_token",
     "lease_until", "ready_at", "expires_at", "updated_at"}
)  # fmt: skip
ACTIVE = ("queued", "running")


class ExportRunningError(Exception):
    """The firm already has an export queued or running (the partial unique index said so)."""


class FirmExportRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    # the request side ------------------------------------------------------------------------
    def candidates(self, firm_id: str) -> list[dict[str, Any]]:
        """Every client of the firm with at least one file an export carries (the per-client
        export's filter: not in the bin, not erased, not refused or still uploading), with its
        restriction from the access projection."""
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                """select f.client_id, coalesce(ca.restricted, false) restricted,
                          coalesce(ca.members, '{}') members
                   from (select distinct client_id from firm_file
                         where firm_id = %s and client_id is not null and deleted_at is null
                           and erased_at is null and status not in ('uploading', 'rejected')) f
                   left join client_access ca on ca.firm_id = %s and ca.client_id = f.client_id
                   order by f.client_id""",
                (firm_id, firm_id),
            ).fetchall()

    def active(self, firm_id: str) -> dict[str, Any] | None:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from firm_export where firm_id = %s and status = any(%s)",
                (firm_id, list(ACTIVE)),
            ).fetchone()

    def create(self, job: dict[str, Any], clients: list[str]) -> dict[str, Any]:
        """The job and its clients in one transaction; ExportRunningError when another export of
        the firm is queued or running."""
        firm = job["firm_id"]
        try:
            with self.fdb.bound(firm) as c:
                row = c.execute(
                    """insert into firm_export (id, firm_id, requested_by, status, clients_total,
                       left_out, created_at, updated_at) values (%s,%s,%s,'queued',%s,%s,%s,%s)
                       returning *""",
                    (job["id"], firm, job["requested_by"], len(clients), job["left_out"],
                     job["created_at"], job["created_at"]),
                ).fetchone()  # fmt: skip
                with c.cursor() as cur:
                    cur.executemany(
                        """insert into firm_export_client (firm_id, export_id, client_id, position)
                           values (%s, %s, %s, %s)""",
                        [(firm, job["id"], client, n) for n, client in enumerate(clients)],
                    )
        except psycopg.errors.UniqueViolation:
            raise ExportRunningError from None
        return one(row)

    def get(self, firm_id: str, export_id: str) -> dict[str, Any] | None:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from firm_export where firm_id = %s and id = %s", (firm_id, export_id)
            ).fetchone()

    def of_firm(self, firm_id: str, limit: int) -> list[dict[str, Any]]:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                """select * from firm_export where firm_id = %s
                   order by created_at desc, id limit %s""",
                (firm_id, limit),
            ).fetchall()

    # the worker side ---------------------------------------------------------------------------
    def due(self, now: datetime) -> list[dict[str, Any]]:
        """Firm and id of every job to run (queued, or running with its lease ended) or to expire
        (ready past ``expires_at``), oldest first: the one read without a bound firm."""
        with self.fdb.db.pool.connection() as c, c.transaction():
            c.execute("select set_config('app.sweep', 'firm_export', true)")
            return c.execute(
                """select firm_id, id from firm_export
                   where (status = any(%s) and (lease_until is null or lease_until < %s))
                      or (status = 'ready' and expires_at <= %s)
                   order by created_at, id""",
                (list(ACTIVE), now, now),
            ).fetchall()

    def claim(
        self, firm_id: str, export_id: str, now: datetime, until: datetime
    ) -> dict[str, Any] | None:
        """Compare-and-set: the job with a new lease token when it was free to run; None when
        another worker holds it or it is no longer active."""
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                """update firm_export set status = 'running', lease_token = %s, lease_until = %s,
                          attempts = attempts + 1, started_at = coalesce(started_at, %s),
                          updated_at = %s
                   where firm_id = %s and id = %s and status = any(%s)
                     and (lease_until is null or lease_until < %s)
                   returning *""",
                (uuid.uuid4(), until, now, now, firm_id, export_id, list(ACTIVE), now),
            ).fetchone()

    def update(self, job: dict[str, Any], changes: dict[str, Any], token: uuid.UUID | None) -> bool:
        """Changes the job while ``token`` still holds its lease (None: whatever holds it, for the
        expiry of a ready job); False when the lease was lost."""
        sets = sql.SQL(", ").join(
            sql.SQL("{} = %s").format(i) for i in column_list(changes, JOB_COLUMNS)
        )
        where: sql.Composable = sql.SQL("firm_id = %s and id = %s")
        args: list[Any] = [*changes.values(), job["firm_id"], job["id"]]
        if token is not None:
            where = sql.SQL("{} and lease_token = %s").format(where)
            args.append(token)
        statement = sql.SQL("update firm_export set {} where {}").format(sets, where)
        with self.fdb.bound(str(job["firm_id"])) as c:
            return c.execute(statement, args).rowcount == 1

    def clients(self, firm_id: str, export_id: Any) -> list[dict[str, Any]]:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                """select client_id, position, done_at, file_count, bytes from firm_export_client
                   where firm_id = %s and export_id = %s order by position""",
                (firm_id, export_id),
            ).fetchall()

    def client_done(
        self,
        job: dict[str, Any],
        client_id: Any,
        counts: tuple[int, int],
        times: tuple[datetime, datetime],
    ) -> bool:
        """Marks one client built, counts it on the job and renews the lease to ``times[1]``, while
        the lease is still held."""
        firm, export_id = str(job["firm_id"]), job["id"]
        now, until = times
        with self.fdb.bound(firm) as c:
            held = c.execute(
                """update firm_export set clients_done = clients_done + 1, updated_at = %s,
                          lease_until = %s
                   where firm_id = %s and id = %s and lease_token = %s""",
                (now, until, firm, export_id, job["lease_token"]),
            ).rowcount
            if held != 1:  # nothing was changed: another worker holds the job now
                return False
            c.execute(
                """update firm_export_client set done_at = %s, file_count = %s, bytes = %s
                   where firm_id = %s and export_id = %s and client_id = %s and done_at is null""",
                (now, counts[0], counts[1], firm, export_id, client_id),
            )
        return True

    def totals(self, firm_id: str, export_id: Any) -> tuple[int, int]:
        """Files and bytes the job's clients hold now (the per-client export's filter)."""
        with self.fdb.bound(firm_id) as c:
            row = c.execute(
                """select count(*) n, coalesce(sum(f.size), 0) b from firm_file f
                   join firm_export_client e on e.firm_id = f.firm_id and e.client_id = f.client_id
                   where f.firm_id = %s and e.export_id = %s and f.deleted_at is null
                     and f.erased_at is null and f.status not in ('uploading', 'rejected')""",
                (firm_id, export_id),
            ).fetchone()
        return (int(row["n"]), int(row["b"])) if row is not None else (0, 0)
