"""PostgreSQL access (psycopg 3, sync, pooled) and the Alembic migrations run at start."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from psycopg import Connection, sql
from psycopg.rows import DictRow, dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from docscan.errors import UnknownColumnError
from docscan.migrations.runner import check_schema, upgrade

STATUSES = (
    "awaiting_upload",
    "uploaded",
    "queued",
    "reading",
    "done",
    "needs_review",
    "unknown",
    "failed",
    "rejected",
)
FINAL_STATUSES = frozenset({"done", "needs_review", "unknown", "failed", "rejected"})

# the columns a status change may set besides status (Database.transition)
TRANSITION_COLUMNS = frozenset(
    {"page_count", "failure_reason", "doc_type", "template_set_version", "size"}
)


class MissingRowError(LookupError):
    """A statement that always yields a row (an aggregate, an insert ... returning) yielded none."""

    def __init__(self) -> None:
        super().__init__("the statement returned no row")


def one(row: DictRow | None) -> DictRow:
    """The row of a statement that always yields one, narrowed for the type checker."""
    if row is None:
        raise MissingRowError
    return row


class Database:
    def __init__(self, conninfo: str, schema: str = "public", max_size: int = 10):
        self.schema = check_schema(schema)
        self.conninfo = conninfo
        self.pool: ConnectionPool[Connection[DictRow]] = ConnectionPool(
            conninfo,
            connection_class=Connection[DictRow],
            min_size=1,
            max_size=max_size,
            kwargs={"row_factory": dict_row, "options": f"-c search_path={schema}"},
            open=False,
        )

    def open(self) -> None:
        self.pool.open(wait=True, timeout=15)
        self.migrate()

    def close(self) -> None:
        self.pool.close()

    def drop_schema(self) -> None:  # tests only
        with self.pool.connection() as c:
            c.execute(
                sql.SQL("drop schema if exists {} cascade").format(sql.Identifier(self.schema))
            )

    def migrate(self) -> None:
        """Alembic upgrade to head (stamps databases made by the former runner first)."""
        upgrade(self.conninfo, self.schema)

    def ping(self) -> None:
        with self.pool.connection() as c:
            c.execute("select 1")

    # ------------------------------------------------------------------ documents
    def insert_document(
        self,
        *,
        owner_id: str,
        case_id: str,
        tax_year: int,
        doc_type_hint: str | None,
        storage_key_for: Any,
        size: int,
        content_type: str,
        actor_id: str,
        workspace_id: str | None = None,
        object_key_id: str | None = None,
    ) -> dict[str, Any]:
        """``owner_id`` is the taxpayer (AC01: ``taxpayer_id`` is written with it);
        ``workspace_id`` the custodian workspace of a managed taxpayer's document, else None;
        ``object_key_id`` ``dek:1`` when its objects are sealed with the taxpayer's key (AC09)."""
        doc_id = uuid.uuid4()
        key = storage_key_for(doc_id)
        with self.pool.connection() as c:
            created = c.execute(
                """insert into document (id, owner_id, taxpayer_id, workspace_id, case_id, tax_year,
                   status, doc_type_hint, storage_key, size, content_type, actor_id, object_key_id)
                   values (%s,%s,%s,%s,%s,%s,'awaiting_upload',%s,%s,%s,%s,%s,%s) returning *""",
                (
                    doc_id,
                    owner_id,
                    owner_id,
                    workspace_id,
                    case_id,
                    tax_year,
                    doc_type_hint,
                    key,
                    size,
                    content_type,
                    actor_id,
                    object_key_id,
                ),
            ).fetchone()
        return one(created)

    def get_document(self, doc_id: uuid.UUID | str) -> dict[str, Any] | None:
        with self.pool.connection() as c:
            return c.execute("select * from document where id = %s", (doc_id,)).fetchone()

    def list_documents(
        self,
        owner_id: str,
        case_id: str | None,
        tax_years: set[int] | None,
        workspace_id: str | None = None,
    ) -> list[dict[str, Any]]:
        """One taxpayer's documents; with ``workspace_id`` (a custodian, AC01) only those that
        workspace holds."""
        sql = "select * from document where owner_id = %s and status <> 'awaiting_upload'"
        args: list[Any] = [owner_id]
        if workspace_id is not None:
            sql = "select * from document where taxpayer_id = %s and workspace_id = %s"
            sql += " and status <> 'awaiting_upload'"
            args = [owner_id, workspace_id]
        if case_id:
            sql += " and case_id = %s"
            args.append(case_id)
        if tax_years is not None:
            sql += " and tax_year = any(%s)"
            args.append(sorted(tax_years))
        sql += " order by created_at, id"
        with self.pool.connection() as c:
            return c.execute(sql, args).fetchall()

    def transition(
        self,
        doc_id: uuid.UUID | str,
        to: str,
        *,
        from_: tuple[str, ...] | None = None,
        **fields: Any,
    ) -> bool:
        """Compare-and-set status change; extra columns may be set. True if a row changed."""
        if not set(fields) <= TRANSITION_COLUMNS:
            raise UnknownColumnError
        sets = [sql.SQL("{} = %s").format(sql.Identifier(k)) for k in fields]
        args: list[Any] = [to, *fields.values(), doc_id]
        condition = sql.SQL("id = %s")
        if from_:
            condition = sql.SQL("id = %s and status = any(%s)")
            args.append(list(from_))
        statement = sql.SQL("update document set {} where {}").format(
            sql.SQL(", ").join([sql.SQL("status = %s, updated_at = now()"), *sets]), condition
        )
        with self.pool.connection() as c:
            return c.execute(statement, args).rowcount > 0

    def stuck_ids(self, older_than_seconds: int) -> list[Any]:
        """Documents still queued or reading whose last change is older than the threshold."""
        with self.pool.connection() as c:
            rows = c.execute(
                """select id from document where status in ('queued','reading')
                   and updated_at < now() - make_interval(secs => %s) order by updated_at""",
                (older_than_seconds,),
            ).fetchall()
        return [r["id"] for r in rows]

    def touch(self, doc_id: uuid.UUID | str) -> None:
        """A scan in progress is not stuck: move ``updated_at`` of a document being read."""
        with self.pool.connection() as c:
            c.execute(
                "update document set updated_at = now() where id = %s and status = 'reading'",
                (doc_id,),
            )

    def claim_requeue(
        self, doc_id: uuid.UUID | str, older_than_seconds: int, max_attempts: int
    ) -> tuple[str, dict[str, Any] | None]:
        """Compare-and-set for a stuck document. Returns ``("requeued", row)`` after setting it back
        to queued with attempts + 1, ``("exhausted", row)`` after marking it failed
        (processing_timeout) when it has used up its attempts, or ``("fresh", None)`` when the
        document is not stuck (any more)."""
        with self.pool.connection() as c, c.transaction():
            row = c.execute(
                """select attempts from document where id = %s and status in ('queued','reading')
                   and updated_at < now() - make_interval(secs => %s) for update""",
                (doc_id, older_than_seconds),
            ).fetchone()
            if row is None:
                return "fresh", None
            if row["attempts"] >= max_attempts:
                done = c.execute(
                    """update document set status='failed', failure_reason='processing_timeout',
                       updated_at=now() where id=%s returning *""",
                    (doc_id,),
                ).fetchone()
                return "exhausted", done
            queued = c.execute(
                """update document set status='queued', attempts=attempts+1, updated_at=now()
                   where id=%s returning *""",
                (doc_id,),
            ).fetchone()
            return "requeued", queued

    def save_result(
        self,
        doc_id: uuid.UUID | str,
        *,
        status: str,
        doc_type: str | None,
        template_set_version: str,
        result: dict[str, Any],
        failure_reason: str | None = None,
    ) -> None:
        """Extraction row and status in one transaction (the worker acks after this commits)."""
        with self.pool.connection() as c, c.transaction():
            # a rescan: the extraction being replaced becomes the next earlier version (row lock
            # first, so two scans of one document number their versions one after the other)
            c.execute(
                """insert into extraction_version
                     (document_id, version, template_set_version, result_json, scanned_at)
                   select e.document_id,
                          (select coalesce(max(v.version), 0) + 1 from extraction_version v
                            where v.document_id = e.document_id),
                          e.template_set_version, e.result_json, e.created_at
                     from extraction e where e.document_id = %s for update of e""",
                (doc_id,),
            )
            c.execute(
                """insert into extraction (document_id, template_set_version, result_json)
                   values (%s,%s,%s)
                   on conflict (document_id) do update set
                     template_set_version = excluded.template_set_version,
                     result_json = excluded.result_json, created_at = now()""",
                (doc_id, template_set_version, Jsonb(result)),
            )
            c.execute(
                """update document set status=%s, doc_type=%s, template_set_version=%s,
                   failure_reason=%s, updated_at=now() where id=%s""",
                (status, doc_type, template_set_version, failure_reason, doc_id),
            )

    def insert_imported(self, docs: list[dict[str, Any]]) -> list[bool]:
        """Documents that come from a structured import (K19): no object is stored, so each row is
        final (``status``) from the start and gets its extraction in the same transaction. A row
        whose id exists already (the same file imported again) is left as it is. Each dict holds
        the ``document`` columns plus ``result``; returns, per dict, whether it was new."""
        created: list[bool] = []
        with self.pool.connection() as c, c.transaction():
            for d in docs:
                row = c.execute(
                    """insert into document (id, owner_id, taxpayer_id, workspace_id, case_id,
                       tax_year, status, doc_type, storage_key, size, content_type, page_count,
                       template_set_version, actor_id)
                       values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,0,%s,%s)
                       on conflict (id) do nothing returning id""",
                    (
                        d["id"],
                        d["owner_id"],
                        d["owner_id"],
                        d["workspace_id"],
                        d["case_id"],
                        d["tax_year"],
                        d["status"],
                        d["doc_type"],
                        d["storage_key"],
                        d["size"],
                        d["content_type"],
                        d["template_set_version"],
                        d["actor_id"],
                    ),
                ).fetchone()
                created.append(row is not None)
                if row is None:
                    continue
                c.execute(
                    """insert into extraction (document_id, template_set_version, result_json)
                       values (%s,%s,%s)""",
                    (d["id"], d["template_set_version"], Jsonb(d["result"])),
                )
        return created

    def get_extraction(self, doc_id: uuid.UUID | str) -> dict[str, Any] | None:
        with self.pool.connection() as c:
            row = c.execute(
                "select result_json, template_set_version from extraction where document_id = %s",
                (doc_id,),
            ).fetchone()
        return row

    def get_extraction_versions(self, doc_id: uuid.UUID | str) -> list[dict[str, Any]]:
        """Every extraction of the document, oldest first, numbered from 1; the last one is the
        current one (what ``get_extraction`` returns)."""
        with self.pool.connection() as c:
            earlier = c.execute(
                """select version, template_set_version, result_json, scanned_at
                   from extraction_version where document_id = %s order by version""",
                (doc_id,),
            ).fetchall()
            current = c.execute(
                """select template_set_version, result_json, created_at as scanned_at
                   from extraction where document_id = %s""",
                (doc_id,),
            ).fetchone()
        if current is not None:
            current["version"] = len(earlier) + 1
            earlier.append(current)
        return earlier

    def delete_document(self, doc_id: uuid.UUID | str) -> bool:
        with self.pool.connection() as c:
            return c.execute("delete from document where id = %s", (doc_id,)).rowcount > 0

    def documents_of_owner(self, owner_id: str) -> list[dict[str, Any]]:
        with self.pool.connection() as c:
            return c.execute("select * from document where owner_id = %s", (owner_id,)).fetchall()

    def documents_of_case(self, case_id: str, owner_id: str | None = None) -> list[dict[str, Any]]:
        """Every document of one case (upload rows included); ``owner_id`` narrows it to that
        taxpayer's documents when the caller knows the owner."""
        sql, args = "select * from document where case_id = %s", [case_id]
        if owner_id is not None:
            sql += " and owner_id = %s"
            args.append(owner_id)
        with self.pool.connection() as c:
            return c.execute(sql, args).fetchall()

    def stale_uploads(
        self, older_than_seconds: int, now: datetime | None = None
    ) -> list[dict[str, Any]]:
        cutoff = (now or datetime.now(UTC)) - timedelta(seconds=older_than_seconds)
        with self.pool.connection() as c:
            return c.execute(
                "select * from document where status = 'awaiting_upload' and created_at < %s",
                (cutoff,),
            ).fetchall()

    def backdate_updated(self, doc_id: uuid.UUID | str, seconds: int) -> None:  # tests only
        with self.pool.connection() as c:
            c.execute(
                "update document set updated_at = updated_at - make_interval(secs => %s) "
                "where id = %s",
                (seconds, doc_id),
            )

    def backdate(self, doc_id: uuid.UUID | str, seconds: int) -> None:  # tests only
        with self.pool.connection() as c:
            c.execute(
                "update document set created_at = created_at - make_interval(secs => %s) "
                "where id = %s",
                (seconds, doc_id),
            )
