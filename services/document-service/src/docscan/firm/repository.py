"""Firm files and the access projection in PostgreSQL. Every transaction binds its firm first
(``app.firm_id``, transaction-local, libs/records FirmScope) and every query still filters by
firm_id: the forced row-level security of migration 0004 is the second line of defence."""

from __future__ import annotations

import builtins
import uuid
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any

from psycopg import Connection, sql
from psycopg.rows import DictRow

from docscan.errors import UnknownColumnError
from docscan.repositories.db import Database, one

from .model import Activity, FileQuery, Viewer

FILE_TYPE = "file"
EVIDENCE_COLUMNS = ("aml_evidence_at", "aml_released_at", "aml_unconfirmed")
EDITABLE_COLUMNS = frozenset(
    {"client_id", "entity_id", "year", "kind", "period", "name", "note", "shared", "status",
     "locked_at", "deleted_at", "page_count", "failure_reason", "size", "doc_type", "sort_by",
     "sort_doc_type", "sort_confidence", "sort_reason", "sort_rules_version", "sort_fields",
     "doc_status", "archived_at", "revision", "revision_by", "revision_at", "content_type",
     "storage_key", "confidential", "confidential_reason", *EVIDENCE_COLUMNS}
)  # fmt: skip
# what a new row may carry besides firm_id: the editable columns and the ones set only at creation
INSERT_COLUMNS = EDITABLE_COLUMNS | {"id", "source", "uploaded_by", "request_id", "request_item_id"}
PORTAL_RIGHTS = frozenset({"sign", "pay", "upload", "approve"})


def column_list(columns: Iterable[str], allowed: frozenset[str]) -> list[sql.Identifier]:
    """The columns as quoted identifiers, each checked against the allow-list of the call site."""
    names = list(columns)
    if not set(names) <= allowed:
        raise UnknownColumnError
    return [sql.Identifier(n) for n in names]


def assignments(columns: Iterable[str], allowed: frozenset[str]) -> sql.Composed:
    """``version = version + 1, updated_at = now(), "<column>" = %s, ...`` for a compare-and-set."""
    sets = [sql.SQL("{} = %s").format(i) for i in column_list(columns, allowed)]
    return sql.SQL(", ").join([sql.SQL("version = version + 1, updated_at = now()"), *sets])


def conjunction(where: list[sql.Composable]) -> sql.Composed:
    return sql.SQL(" and ").join(where)


class FirmDatabase:
    """Transactions bound to one firm."""

    def __init__(self, db: Database):
        self.db = db

    @contextmanager
    def bound(self, firm_id: str) -> Iterator[Connection[DictRow]]:
        with self.db.pool.connection() as c, c.transaction():
            c.execute("select set_config('app.firm_id', %s, true)", (str(firm_id),))
            yield c


def add_activity(c: Connection[DictRow], firm_id: str, record_id: Any, line: Activity) -> None:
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
        columns = [sql.Identifier("firm_id"), *column_list(row, INSERT_COLUMNS)]
        statement = sql.SQL("insert into firm_file ({}) values ({}) returning *").format(
            sql.SQL(",").join(columns), sql.SQL(",").join([sql.Placeholder()] * len(columns))
        )
        with self.fdb.bound(firm_id) as c:
            created = one(c.execute(statement, [firm_id, *row.values()]).fetchone())
            add_activity(c, firm_id, row["id"], line)
        return created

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
        statement = sql.SQL(
            "update firm_file set {} where firm_id = %s and id = %s and version = %s returning *"
        ).format(assignments(changes, EDITABLE_COLUMNS))
        with self.fdb.bound(firm_id) as c:
            row = c.execute(statement, [*changes.values(), firm_id, file_id, version]).fetchone()
            if row is not None:
                for line in lines:
                    add_activity(c, firm_id, file_id, line)
        return row

    def list(
        self, firm_id: str, query: FileQuery, viewer: Viewer, limit: int
    ) -> list[dict[str, Any]]:
        where, args = _filters(firm_id, query, viewer)
        if query.after is not None:
            where.append(sql.SQL("(f.created_at, f.id::text) < (%s, %s)"))
            args += [query.after[0], query.after[1]]
        select, join, lead = _new_parts(viewer)
        statement = sql.SQL(
            "select f.*, {} as is_new from firm_file f {} where {} "
            "order by f.created_at desc, f.id::text desc limit %s"
        ).format(select, join, conjunction(where))
        with self.fdb.bound(firm_id) as c:
            return c.execute(statement, [*lead, *args, limit]).fetchall()

    def counts(self, firm_id: str, query: FileQuery, viewer: Viewer) -> dict[str, int]:
        """Files per status for the filter chips (the status filter itself left out)."""
        where, args = _filters(firm_id, query.without_status(), viewer)
        _, join, lead = _new_parts(viewer)
        statement = sql.SQL(
            "select f.status, count(*) n from firm_file f {} where {} group by 1"
        ).format(join, conjunction(where))
        with self.fdb.bound(firm_id) as c:
            rows = c.execute(statement, [*lead, *args]).fetchall()
        return {r["status"]: r["n"] for r in rows}

    def periods(
        self, firm_id: str, query: FileQuery, viewer: Viewer
    ) -> builtins.list[dict[str, Any]]:
        """The periods of the files the filters select (the period filter itself left out)."""
        where, args = _filters(firm_id, query.without_period(), viewer)
        _, join, lead = _new_parts(viewer)
        statement = sql.SQL(
            "select f.period, count(*) n from firm_file f {} where {} "
            "and f.period is not null group by 1 order by 1 desc"
        ).format(join, conjunction(where))
        with self.fdb.bound(firm_id) as c:
            return c.execute(statement, [*lead, *args]).fetchall()

    def new_count(self, firm_id: str, query: FileQuery, viewer: Viewer) -> int:
        """Files new since the viewer's last visit among those the filters select."""
        where, args = _filters(firm_id, replace(query.without_status(), only_new=True), viewer)
        _, join, lead = _new_parts(viewer)
        statement = sql.SQL("select count(*) n from firm_file f {} where {}").format(
            join, conjunction(where)
        )
        with self.fdb.bound(firm_id) as c:
            return int(one(c.execute(statement, [*lead, *args]).fetchone())["n"])

    def folders(
        self, firm_id: str, query: FileQuery, viewer: Viewer
    ) -> builtins.list[dict[str, Any]]:
        """The folders (year, kind) of the files the filters select, with counts."""
        where, args = _filters(firm_id, query.without_folder(), viewer)
        _, join, lead = _new_parts(viewer)
        statement = sql.SQL(
            "select f.year, f.kind, count(*) n from firm_file f {} "
            "where {} group by 1, 2 order by 1 desc, 2 nulls first"
        ).format(join, conjunction(where))
        with self.fdb.bound(firm_id) as c:
            return c.execute(statement, [*lead, *args]).fetchall()

    def history(
        self, firm_id: str, file_id: uuid.UUID, after: tuple[datetime, str] | None, limit: int
    ) -> builtins.list[dict[str, Any]]:
        query = (
            "select * from record_activity where firm_id = %s and record_type = %s "
            "and record_id = %s"
        )
        args: builtins.list[Any] = [firm_id, FILE_TYPE, file_id]
        if after is not None:
            query += " and (at, id::text) < (%s, %s)"
            args += [after[0], after[1]]
        query += " order by at desc, id::text desc limit %s"
        with self.fdb.bound(firm_id) as c:
            return c.execute(query, [*args, limit]).fetchall()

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


def _filters(firm_id: str, q: FileQuery, viewer: Viewer) -> tuple[list[sql.Composable], list[Any]]:
    """The conditions (SQL from literals only, every value a bound parameter) and their values."""
    where: list[sql.Composable] = [
        sql.SQL("f.firm_id = %s"),
        sql.SQL("f.status not in ('uploading', 'rejected')"),
        sql.SQL("f.erased_at is null"),
        sql.SQL("f.deleted_at is not null" if q.deleted else "f.deleted_at is null"),
    ]
    args: list[Any] = [firm_id]
    for condition, value in (
        ("f.client_id = %s", q.client),
        ("f.entity_id = %s", q.entity),
        ("f.year = %s", q.year),
        ("f.kind = %s", q.kind),
    ):
        if value is not None:
            where.append(sql.SQL(condition))
            args.append(value)
    if q.statuses:
        where.append(sql.SQL("f.status = any(%s)"))
        args.append(list(q.statuses))
    _store_filters(q, where, args)
    if q.text:
        where.append(sql.SQL("f.name ilike %s"))
        args.append(
            "%" + q.text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        )
    viewer_where, viewer_args = _viewer_filter(viewer)
    return where + viewer_where, args + viewer_args


NIL = "00000000-0000-0000-0000-000000000000"
FIRST_VISIT_DAYS = 14  # without a marker, what arrived in this many days counts as new


def _store_filters(q: FileQuery, where: list[sql.Composable], args: list[Any]) -> None:
    """Period, document status (the archive is left out unless asked for or in the bin), source
    and 'new since my last visit' (the ``is_new`` expression of ``_new_parts``)."""
    if q.period:
        where.append(sql.SQL("f.period like %s" if len(q.period) == 4 else "f.period = %s"))
        args.append(q.period + "-%" if len(q.period) == 4 else q.period)
    if q.doc_status:
        where.append(sql.SQL("f.doc_status = %s"))
        args.append(q.doc_status)
    elif not q.deleted:
        where.append(sql.SQL("f.doc_status <> 'archived'"))
    if q.source:
        where.append(sql.SQL("f.source = %s"))
        args.append(q.source)
    if q.only_new:
        where.append(NEW_EXPRESSION)


NEW_EXPRESSION = sql.SQL(
    "(f.created_at > coalesce(v.visited_at, now() - make_interval(days => {}))"
    " and f.uploaded_by <> me.sub)"
).format(sql.Literal(FIRST_VISIT_DAYS))
VISIT_JOIN = sql.SQL(
    "cross join (select %s::text as sub) me left join file_visit v on v.firm_id = f.firm_id "
    "and v.member_sub = me.sub and v.client_id = f.client_id "
    "and v.entity_key = coalesce(f.entity_id, {}::uuid)"
).format(sql.Literal(NIL))


def _new_parts(viewer: Viewer) -> tuple[sql.Composable, sql.Composable, list[Any]]:
    """The ``is_new`` select expression, the join it needs and the placeholders of the join. A
    portal contact has no visits (the query then never asks for ``only_new``)."""
    if viewer.contact:
        return sql.SQL("false"), sql.SQL(""), []
    return NEW_EXPRESSION, VISIT_JOIN, [viewer.sub]


def _viewer_filter(viewer: Viewer) -> tuple[list[sql.Composable], list[Any]]:
    """A member does not see restricted clients they are not assigned to (unless their role reads
    restricted clients); a contact sees shared files and their own uploads of the clients (and
    entities) their portal access covers, never a confidential one (V23)."""
    if viewer.contact:
        return [
            sql.SQL("not f.confidential"),
            sql.SQL("(f.shared or f.uploaded_by = %s)"),
            sql.SQL("""exists (select 1 from portal_access pa where pa.firm_id = f.firm_id
               and pa.account_sub = %s and pa.client_id = f.client_id
               and (cardinality(pa.entity_ids) = 0 or f.entity_id::text = any(pa.entity_ids)))"""),
        ], [viewer.sub, viewer.sub]
    if viewer.sees_restricted:
        return [], []
    return [
        sql.SQL("""not exists (select 1 from client_access ca where ca.firm_id = f.firm_id
           and ca.client_id = f.client_id and ca.restricted and not (%s = any(ca.members)))""")
    ], [viewer.sub]


class AccessRepository:
    """The service's copy of client_access, member_status and portal_access (libs/records
    AccessProjection), fed from practice-service's and identity-service's events. Every write takes
    the event's time ``at`` and changes nothing when a newer event about the same member, client or
    access was applied (``projection_time``, libs/records ProjectionClock)."""

    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    @staticmethod
    def _newest(c: Connection[DictRow], firm_id: str, kind: str, key: str, at: datetime) -> bool:
        """Moves the clock of ``key`` to ``at``; False when something newer was applied."""
        moved = c.execute(
            """insert into projection_time (firm_id, kind, key, at) values (%s,%s,%s,%s)
               on conflict (firm_id, kind, key) do update set at = excluded.at
               where projection_time.at <= excluded.at""",
            (firm_id, kind, str(key), at),
        )
        return moved.rowcount == 1

    def client_access_changed(
        self, firm_id: str, client_id: str, restricted: bool, members: list[str], at: datetime
    ) -> None:
        with self.fdb.bound(firm_id) as c:
            if not self._newest(c, firm_id, "client_access", client_id, at):
                return
            c.execute(
                """insert into client_access (firm_id, client_id, restricted, members)
                   values (%s,%s,%s,%s) on conflict (firm_id, client_id) do update set
                   restricted = excluded.restricted, members = excluded.members""",
                (firm_id, client_id, restricted, sorted(members)),
            )

    def member_status_changed(
        self, firm_id: str, member_sub: str, active: bool, at: datetime
    ) -> None:
        with self.fdb.bound(firm_id) as c:
            if not self._newest(c, firm_id, "member_status", member_sub, at):
                return
            c.execute(
                """insert into member_status (firm_id, member_sub, active) values (%s,%s,%s)
                   on conflict (firm_id, member_sub) do update set active = excluded.active""",
                (firm_id, member_sub, active),
            )

    def portal_access_changed(self, firm_id: str, grant: dict[str, Any], at: datetime) -> None:
        """An active access with an account is kept (replacing the earlier one); anything else
        (invited, removed, deleted) gives no access any more."""
        sub = grant.get("accountId")
        with self.fdb.bound(firm_id) as c:
            if not self._newest(c, firm_id, "portal_access", grant["portalAccessId"], at):
                return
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
