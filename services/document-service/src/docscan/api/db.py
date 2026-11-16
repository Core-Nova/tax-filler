"""PostgreSQL access (psycopg 3, sync, pooled) and the SQL migrations applied at start."""

from __future__ import annotations

import re
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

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

MIGRATIONS: list[tuple[int, str]] = [
    (
        1,
        """
        create table document (
            id uuid primary key,
            owner_id text not null,
            case_id text not null,
            tax_year integer not null,
            status text not null check (status in (
                'awaiting_upload','uploaded','queued','reading','done',
                'needs_review','unknown','failed','rejected')),
            doc_type_hint text,
            doc_type text,
            storage_key text not null,
            size bigint not null,
            content_type text not null,
            page_count integer,
            failure_reason text,
            template_set_version text,
            actor_id text not null,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now()
        );
        create index document_owner_case_idx on document (owner_id, case_id);
        create index document_status_created_idx on document (status, created_at);
        create table extraction (
            document_id uuid primary key references document (id) on delete cascade,
            template_set_version text not null,
            result_json jsonb not null,
            created_at timestamptz not null default now()
        );
        """,
    ),
    (
        2,
        """
        alter table document add column attempts integer not null default 1;
        """,
    ),
]

_SCHEMA_RE = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


class Database:
    def __init__(self, conninfo: str, schema: str = "public", max_size: int = 10):
        if not _SCHEMA_RE.match(schema):
            raise ValueError("invalid schema name")
        self.schema = schema
        self.pool = ConnectionPool(
            conninfo,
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
            c.execute(f'drop schema if exists "{self.schema}" cascade')

    # ------------------------------------------------------------------ migrations
    def migrate(self) -> None:
        with self.pool.connection() as c:
            c.execute(f'create schema if not exists "{self.schema}"')
            c.execute("select pg_advisory_xact_lock(hashtext(%s))", (f"docmig:{self.schema}",))
            c.execute(
                "create table if not exists schema_migrations "
                "(version integer primary key, applied_at timestamptz not null default now())"
            )
            done = {r["version"] for r in c.execute("select version from schema_migrations")}
            for version, sql in MIGRATIONS:
                if version not in done:
                    c.execute(sql)
                    c.execute("insert into schema_migrations (version) values (%s)", (version,))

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
    ) -> dict[str, Any]:
        doc_id = uuid.uuid4()
        key = storage_key_for(doc_id)
        with self.pool.connection() as c:
            return c.execute(
                """insert into document (id, owner_id, case_id, tax_year, status, doc_type_hint,
                   storage_key, size, content_type, actor_id)
                   values (%s,%s,%s,%s,'awaiting_upload',%s,%s,%s,%s,%s) returning *""",
                (doc_id, owner_id, case_id, tax_year, doc_type_hint, key, size, content_type,
                 actor_id),
            ).fetchone()  # type: ignore[return-value]

    def get_document(self, doc_id: uuid.UUID | str) -> dict[str, Any] | None:
        with self.pool.connection() as c:
            return c.execute("select * from document where id = %s", (doc_id,)).fetchone()

    def list_documents(
        self, owner_id: str, case_id: str | None, tax_years: set[int] | None
    ) -> list[dict[str, Any]]:
        sql = "select * from document where owner_id = %s and status <> 'awaiting_upload'"
        args: list[Any] = [owner_id]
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
        allowed = {"page_count", "failure_reason", "doc_type", "template_set_version", "size"}
        if not set(fields) <= allowed:
            raise ValueError("unknown column")
        sets = ["status = %s", "updated_at = now()"] + [f"{k} = %s" for k in fields]
        args: list[Any] = [to, *fields.values(), doc_id]
        sql = f"update document set {', '.join(sets)} where id = %s"
        if from_:
            sql += " and status = any(%s)"
            args.append(list(from_))
        with self.pool.connection() as c:
            return c.execute(sql, args).rowcount > 0

    def stuck_ids(self, older_than_seconds: int) -> list[Any]:
        """Documents still queued or reading whose last change is older than the threshold."""
        with self.pool.connection() as c:
            rows = c.execute(
                """select id from document where status in ('queued','reading')
                   and updated_at < now() - make_interval(secs => %s) order by updated_at""",
                (older_than_seconds,),
            ).fetchall()
        return [r["id"] for r in rows]

    def claim_requeue(
        self, doc_id: uuid.UUID | str, older_than_seconds: int, max_attempts: int
    ) -> tuple[str, dict[str, Any] | None]:
        """Compare-and-set for a stuck document. Returns ``("requeued", row)`` after setting it back
        to queued with attempts + 1, ``("exhausted", row)`` after marking it failed
        (processing_timeout) when it has used up its attempts, or ``("fresh", None)`` when the
        document is not stuck (any more)."""
        stale = "status in ('queued','reading') and updated_at < now() - make_interval(secs => %s)"
        with self.pool.connection() as c, c.transaction():
            row = c.execute(
                f"select attempts from document where id = %s and {stale} for update",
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

    def get_extraction(self, doc_id: uuid.UUID | str) -> dict[str, Any] | None:
        with self.pool.connection() as c:
            row = c.execute(
                "select result_json, template_set_version from extraction where document_id = %s",
                (doc_id,),
            ).fetchone()
        return row

    def delete_document(self, doc_id: uuid.UUID | str) -> bool:
        with self.pool.connection() as c:
            return c.execute("delete from document where id = %s", (doc_id,)).rowcount > 0

    def documents_of_owner(self, owner_id: str) -> list[dict[str, Any]]:
        with self.pool.connection() as c:
            return c.execute("select * from document where owner_id = %s", (owner_id,)).fetchall()

    def stale_uploads(self, older_than_seconds: int, now: datetime | None = None) -> list[dict]:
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
