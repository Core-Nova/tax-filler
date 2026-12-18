"""Firm files and the access projection in PostgreSQL. Every transaction binds its firm first
(``app.firm_id``, transaction-local, libs/records FirmScope) and every query still filters by
firm_id: the forced row-level security of migration 0004 is the second line of defence."""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any

from psycopg import Connection

from docscan.repositories.db import Database

from .model import Activity, FileQuery, Viewer

FILE_TYPE = "file"
EDITABLE_COLUMNS = frozenset(
    {"client_id", "entity_id", "year", "kind", "period", "name", "note", "shared", "status",
     "locked_at", "deleted_at", "page_count", "failure_reason", "size",
     "sort_by", "sort_doc_type", "sort_confidence", "sort_reason", "sort_rules_version",
     "sort_fields", "doc_status", "archived_at", "revision", "revision_by", "revision_at",
     "storage_key", "content_type"}
)  # fmt: skip
PORTAL_RIGHTS = frozenset({"sign", "pay", "upload", "approve"})


class FirmDatabase:
    """Transactions bound to one firm."""

    def __init__(self, db: Database):
        self.db = db

    @contextmanager
    def bound(self, firm_id: str) -> Iterator[Connection]:
        with self.db.pool.connection() as c, c.transaction():
            c.execute("select set_config('app.firm_id', %s, true)", (str(firm_id),))
            yield c


def add_activity(c: Connection, firm_id: str, record_id: Any, line: Activity) -> None:
    c.execute(
        """insert into record_activity (id, firm_id, record_type, record_id, at, actor_id, kind,
           from_status, to_status, changes, note) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        (uuid.uuid4(), firm_id, FILE_TYPE, record_id, datetime.now(UTC), line.actor_id,
         line.kind, line.from_status, line.to_status, list(line.changes), line.note),
    )  # fmt: skip


class FileRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    def insert(self, firm_id: str, row: dict[str, Any], line: Activity) -> dict[str, Any]:
        columns = ["firm_id", *row]
        marks = ",".join(["%s"] * len(columns))
        with self.fdb.bound(firm_id) as c:
            created = c.execute(
                f"insert into firm_file ({','.join(columns)}) values ({marks}) returning *",
                [firm_id, *row.values()],
            ).fetchone()
            add_activity(c, firm_id, row["id"], line)
        return created  # type: ignore[return-value]

    def get(self, firm_id: str, file_id: uuid.UUID) -> dict[str, Any] | None:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from firm_file where firm_id = %s and id = %s and erased_at is null",
                (firm_id, file_id),
            ).fetchone()

    def update(
        self,
        firm_id: str,
        file_id: uuid.UUID,
        version: int,
        changes: dict[str, Any],
        lines: list[Activity],
    ) -> dict[str, Any] | None:
        """Compare-and-set on ``version``: the row after the change, None when it was stale."""
        if not set(changes) <= EDITABLE_COLUMNS:
            raise ValueError("unknown column")
        sets = ["version = version + 1", "updated_at = now()"] + [f"{k} = %s" for k in changes]
        with self.fdb.bound(firm_id) as c:
            row = c.execute(
                f"update firm_file set {', '.join(sets)} "
                "where firm_id = %s and id = %s and version = %s returning *",
                [*changes.values(), firm_id, file_id, version],
            ).fetchone()
            if row is not None:
                for line in lines:
                    add_activity(c, firm_id, file_id, line)
        return row

    def list(
        self, firm_id: str, query: FileQuery, viewer: Viewer, limit: int
    ) -> list[dict[str, Any]]:
        where, args = _filters(firm_id, query, viewer)
        if query.after is not None:
            where.append("(f.created_at, f.id::text) < (%s, %s)")
            args += [query.after[0], query.after[1]]
        select, join, lead = _new_parts(viewer)
        sql = (
            f"select f.*, {select} as is_new from firm_file f {join} "
            f"where {' and '.join(where)} order by f.created_at desc, f.id::text desc limit %s"
        )
        with self.fdb.bound(firm_id) as c:
            return c.execute(sql, [*lead, *args, limit]).fetchall()

    def counts(self, firm_id: str, query: FileQuery, viewer: Viewer) -> dict[str, int]:
        """Files per status for the filter chips (the status filter itself left out)."""
        where, args = _filters(firm_id, query.without_status(), viewer)
        _, join, lead = _new_parts(viewer)
        sql = (
            f"select f.status, count(*) n from firm_file f {join} "
            f"where {' and '.join(where)} group by 1"
        )
        with self.fdb.bound(firm_id) as c:
            return {r["status"]: r["n"] for r in c.execute(sql, [*lead, *args]).fetchall()}

    def periods(self, firm_id: str, query: FileQuery, viewer: Viewer) -> list[dict[str, Any]]:
        """The periods of the files the filters select (the period filter itself left out)."""
        where, args = _filters(firm_id, query.without_period(), viewer)
        _, join, lead = _new_parts(viewer)
        sql = (
            f"select f.period, count(*) n from firm_file f {join} where {' and '.join(where)} "
            "and f.period is not null group by 1 order by 1 desc"
        )
        with self.fdb.bound(firm_id) as c:
            return c.execute(sql, [*lead, *args]).fetchall()

    def new_count(self, firm_id: str, query: FileQuery, viewer: Viewer) -> int:
        """Files new since the viewer's last visit among those the filters select."""
        where, args = _filters(firm_id, replace(query.without_status(), only_new=True), viewer)
        _, join, lead = _new_parts(viewer)
        sql = f"select count(*) n from firm_file f {join} where {' and '.join(where)}"
        with self.fdb.bound(firm_id) as c:
            return c.execute(sql, [*lead, *args]).fetchone()["n"]  # type: ignore[index]

    def folders(self, firm_id: str, query: FileQuery, viewer: Viewer) -> list[dict[str, Any]]:
        """The folders (year, kind) of the files the filters select, with counts."""
        where, args = _filters(firm_id, query.without_folder(), viewer)
        _, join, lead = _new_parts(viewer)
        sql = (
            f"select f.year, f.kind, count(*) n from firm_file f {join} "
            f"where {' and '.join(where)} group by 1, 2 order by 1 desc, 2 nulls first"
        )
        with self.fdb.bound(firm_id) as c:
            return c.execute(sql, [*lead, *args]).fetchall()

    def history(
        self, firm_id: str, file_id: uuid.UUID, after: tuple[datetime, str] | None, limit: int
    ) -> list[dict[str, Any]]:
        sql = (
            "select * from record_activity where firm_id = %s and record_type = %s "
            "and record_id = %s"
        )
        args: list[Any] = [firm_id, FILE_TYPE, file_id]
        if after is not None:
            sql += " and (at, id::text) < (%s, %s)"
            args += [after[0], after[1]]
        sql += " order by at desc, id::text desc limit %s"
        with self.fdb.bound(firm_id) as c:
            return c.execute(sql, [*args, limit]).fetchall()

    def idempotent(self, firm_id: str, key: uuid.UUID) -> dict[str, Any] | None:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select request_hash, body from idempotency_key where firm_id = %s and key = %s",
                (firm_id, key),
            ).fetchone()

    def remember(self, firm_id: str, key: uuid.UUID, request_hash: str, file_id: str) -> None:
        with self.fdb.bound(firm_id) as c:
            c.execute(
                "insert into idempotency_key (firm_id, key, request_hash, status, body, "
                "created_at) values (%s,%s,%s,201,%s,now()) on conflict do nothing",
                (firm_id, key, request_hash, file_id),
            )


def _filters(firm_id: str, q: FileQuery, viewer: Viewer) -> tuple[list[str], list[Any]]:
    where = ["f.firm_id = %s", "f.status not in ('uploading', 'rejected')", "f.erased_at is null"]
    args: list[Any] = [firm_id]
    where.append("f.deleted_at is not null" if q.deleted else "f.deleted_at is null")
    for column, value in (
        ("client_id", q.client),
        ("entity_id", q.entity),
        ("year", q.year),
        ("kind", q.kind),
    ):
        if value is not None:
            where.append(f"f.{column} = %s")
            args.append(value)
    if q.statuses:
        where.append("f.status = any(%s)")
        args.append(list(q.statuses))
    _store_filters(q, where, args)
    if q.text:
        where.append("f.name ilike %s")
        args.append(
            "%" + q.text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        )
    viewer_where, viewer_args = _viewer_filter(viewer)
    return where + viewer_where, args + viewer_args


NIL = "00000000-0000-0000-0000-000000000000"
FIRST_VISIT_DAYS = 14  # without a marker, what arrived in this many days counts as new


def _store_filters(q: FileQuery, where: list[str], args: list[Any]) -> None:
    """Period, document status (the archive is left out unless asked for or in the bin), source
    and 'new since my last visit' (the ``is_new`` expression of ``_new_parts``)."""
    if q.period:
        where.append("f.period like %s" if len(q.period) == 4 else "f.period = %s")
        args.append(q.period + "-%" if len(q.period) == 4 else q.period)
    if q.doc_status:
        where.append("f.doc_status = %s")
        args.append(q.doc_status)
    elif not q.deleted:
        where.append("f.doc_status <> 'archived'")
    if q.source:
        where.append("f.source = %s")
        args.append(q.source)
    if q.only_new:
        where.append(NEW_EXPRESSION)


NEW_EXPRESSION = (
    f"(f.created_at > coalesce(v.visited_at, now() - interval '{FIRST_VISIT_DAYS} days')"
    " and f.uploaded_by <> me.sub)"
)
VISIT_JOIN = (
    "cross join (select %s::text as sub) me left join file_visit v on v.firm_id = f.firm_id "
    "and v.member_sub = me.sub and v.client_id = f.client_id "
    f"and v.entity_key = coalesce(f.entity_id, '{NIL}'::uuid)"
)


def _new_parts(viewer: Viewer) -> tuple[str, str, list[Any]]:
    """The ``is_new`` select expression, the join it needs and the placeholders of the join. A
    portal contact has no visits (the query then never asks for ``only_new``)."""
    if viewer.contact:
        return "false", "", []
    return NEW_EXPRESSION, VISIT_JOIN, [viewer.sub]


def _viewer_filter(viewer: Viewer) -> tuple[list[str], list[Any]]:
    """A member does not see restricted clients they are not assigned to (unless their role reads
    restricted clients); a contact sees shared files and their own uploads of the clients (and
    entities) their portal access covers."""
    if viewer.contact:
        return [
            "(f.shared or f.uploaded_by = %s)",
            """exists (select 1 from portal_access pa where pa.firm_id = f.firm_id
               and pa.account_sub = %s and pa.client_id = f.client_id
               and (cardinality(pa.entity_ids) = 0 or f.entity_id::text = any(pa.entity_ids)))""",
        ], [viewer.sub, viewer.sub]
    if viewer.sees_restricted:
        return [], []
    return [
        """not exists (select 1 from client_access ca where ca.firm_id = f.firm_id
           and ca.client_id = f.client_id and ca.restricted and not (%s = any(ca.members)))"""
    ], [viewer.sub]


class AccessRepository:
    """The service's copy of client_access, member_status and portal_access (libs/records
    AccessProjection), fed from practice-service's and identity-service's events."""

    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    def client_access_changed(
        self, firm_id: str, client_id: str, restricted: bool, members: list[str]
    ) -> None:
        with self.fdb.bound(firm_id) as c:
            c.execute(
                """insert into client_access (firm_id, client_id, restricted, members)
                   values (%s,%s,%s,%s) on conflict (firm_id, client_id) do update set
                   restricted = excluded.restricted, members = excluded.members""",
                (firm_id, client_id, restricted, sorted(members)),
            )

    def member_status_changed(self, firm_id: str, member_sub: str, active: bool) -> None:
        with self.fdb.bound(firm_id) as c:
            c.execute(
                """insert into member_status (firm_id, member_sub, active) values (%s,%s,%s)
                   on conflict (firm_id, member_sub) do update set active = excluded.active""",
                (firm_id, member_sub, active),
            )

    def portal_access_changed(self, firm_id: str, grant: dict[str, Any]) -> None:
        """An active access with an account is kept (replacing the earlier one); anything else
        (invited, removed, deleted) gives no access any more."""
        sub = grant.get("accountId")
        with self.fdb.bound(firm_id) as c:
            if not grant.get("active") or not sub:
                c.execute(
                    "delete from portal_access where firm_id = %s and access_id = %s",
                    (firm_id, grant["portalAccessId"]),
                )
                return
            c.execute(
                """insert into portal_access (firm_id, access_id, account_sub, client_id, rights,
                   entity_ids) values (%s,%s,%s,%s,%s,%s) on conflict (firm_id, access_id) do update
                   set account_sub = excluded.account_sub, client_id = excluded.client_id,
                   rights = excluded.rights, entity_ids = excluded.entity_ids""",
                (firm_id, grant["portalAccessId"], sub, grant["clientId"],
                 sorted(r for r in grant.get("rights", []) if r in PORTAL_RIGHTS),
                 sorted(str(e) for e in grant.get("entityIds", []))),
            )  # fmt: skip

    def facts(
        self, firm_id: str, sub: str, client_id: str | None, entity_id: str | None
    ) -> dict[str, Any]:
        """``inactive``, ``restricted_members`` (None: not restricted) and ``portal_rights`` (None:
        no portal access to that client and entity) for one decision."""
        with self.fdb.bound(firm_id) as c:
            status = c.execute(
                "select active from member_status where firm_id = %s and member_sub = %s",
                (firm_id, sub),
            ).fetchone()
            access = None
            grants: list[dict[str, Any]] = []
            if client_id is not None:
                access = c.execute(
                    """select restricted, members from client_access
                       where firm_id = %s and client_id = %s""",
                    (firm_id, client_id),
                ).fetchone()
                grants = c.execute(
                    """select rights, entity_ids from portal_access
                       where firm_id = %s and account_sub = %s and client_id = %s""",
                    (firm_id, sub, client_id),
                ).fetchall()
        return {
            "inactive": status is not None and not status["active"],
            "restricted_members": frozenset(access["members"])
            if access is not None and access["restricted"]
            else None,
            "portal_rights": _portal_rights(grants, entity_id),
        }


def _portal_rights(grants: list[dict[str, Any]], entity_id: str | None) -> frozenset[str] | None:
    """libs/records PortalRights: every usable access gives portal.read and portal.message, each
    right portal.<right>; an access limited to some entities does not cover another entity's
    file."""
    usable = [
        g
        for g in grants
        if not g["entity_ids"] or (entity_id is not None and entity_id in g["entity_ids"])
    ]
    if not usable:
        return None
    rights = {r for g in usable for r in g["rights"] if r in PORTAL_RIGHTS}
    return frozenset({"portal.read", "portal.message"} | {f"portal.{r}" for r in rights})
