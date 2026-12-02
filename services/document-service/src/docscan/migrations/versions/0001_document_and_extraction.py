"""Document and extraction tables (the former migration 1).

Revision ID: 0001
Revises:
"""

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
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
        )
        """
    )
    op.execute("create index document_owner_case_idx on document (owner_id, case_id)")
    op.execute("create index document_status_created_idx on document (status, created_at)")
    op.execute(
        """
        create table extraction (
            document_id uuid primary key references document (id) on delete cascade,
            template_set_version text not null,
            result_json jsonb not null,
            created_at timestamptz not null default now()
        )
        """
    )
