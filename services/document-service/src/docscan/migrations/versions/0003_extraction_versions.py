"""Earlier extractions kept on rescan (PV18).

A rescan moves the extraction being replaced into ``extraction_version``; ``extraction`` stays the
current one.

Revision ID: 0003
Revises: 0002
"""

from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        create table extraction_version (
            document_id uuid not null references document (id) on delete cascade,
            version integer not null check (version > 0),
            template_set_version text not null,
            result_json jsonb not null,
            scanned_at timestamptz not null,
            superseded_at timestamptz not null default now(),
            primary key (document_id, version)
        )
        """
    )
