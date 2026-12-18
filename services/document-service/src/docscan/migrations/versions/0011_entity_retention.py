"""Retention and deletion per entity (AF28): a firm's own retention period and legal hold for one
entity of a client, the erasure runs (ids and counts only) and the mark on an erased file.

Expand only: two new tables and two nullable columns on ``firm_file``. An erased file keeps its row
(``erased_at``, ``erasure_id``; name and note blanked, bytes gone) so a reference from elsewhere
finds a tombstone rather than nothing; every read of the files leaves erased rows out. Forced
row-level security on ``firm_id`` for both tables (0004).

Revision ID: 0011
Revises: 0010
"""

from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

COLUMNS = """
alter table firm_file
    add column erased_at  timestamptz,
    add column erasure_id uuid;
create index firm_file_entity on firm_file (firm_id, client_id, entity_id) where erased_at is null;
"""

TABLES = """
create table entity_retention (
    firm_id     uuid not null,
    client_id   uuid not null,
    entity_id   uuid not null,
    closed_on   date,
    keep_years  integer check (keep_years is null or keep_years between 0 and 100),
    legal_hold  boolean not null default false,
    version     integer not null default 1 check (version > 0),
    updated_by  text not null,
    updated_at  timestamptz not null default now(),
    primary key (firm_id, entity_id)
);
create index entity_retention_client on entity_retention (firm_id, client_id);

create table entity_erasure (
    id          uuid primary key,
    firm_id     uuid not null,
    client_id   uuid not null,
    entity_id   uuid not null,
    actor_id    text not null,
    act_id      text,
    at          timestamptz not null,
    files       integer not null check (files >= 0),
    versions    integer not null check (versions >= 0),
    statements  integer not null check (statements >= 0),
    bytes       bigint not null check (bytes >= 0),
    kept        integer not null check (kept >= 0),
    failed      integer not null check (failed >= 0)
);
create index entity_erasure_entity on entity_erasure (firm_id, entity_id, at desc);
"""


def policy(table: str) -> str:
    return f"""
alter table {table} enable row level security;
alter table {table} force row level security;
create policy {table}_firm on {table}
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
"""


def upgrade() -> None:
    op.execute(COLUMNS)
    op.execute(TABLES)
    for table in ("entity_retention", "entity_erasure"):
        op.execute(policy(table))
