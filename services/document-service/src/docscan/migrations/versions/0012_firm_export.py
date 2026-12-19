"""An export of every client's firm files (AF27): one job per request and one row per client it
covers, ids and counts only.

Expand only: two new tables. At most one export per firm is queued or running (partial unique
index). Forced row-level security on ``firm_id`` for both (0004); the extra select policy lets the
worker's sweep (``app.sweep = 'firm_export'``) find the jobs to run or expire across firms, and
nothing else: every write binds the firm.

Revision ID: 0012
Revises: 0011
"""

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None

TABLES = """
create table firm_export (
    id             uuid primary key,
    firm_id        uuid not null,
    requested_by   text not null,
    status         text not null check (status in ('queued','running','ready','failed','expired')),
    clients_total  integer not null check (clients_total >= 0),
    clients_done   integer not null default 0 check (clients_done >= 0),
    left_out       integer not null default 0 check (left_out >= 0),
    file_count     integer,
    size           bigint,
    sha256         text,
    failure        text,
    attempts       integer not null default 0 check (attempts >= 0),
    lease_token    uuid,
    lease_until    timestamptz,
    created_at     timestamptz not null,
    updated_at     timestamptz not null,
    started_at     timestamptz,
    ready_at       timestamptz,
    expires_at     timestamptz
);
create unique index firm_export_active on firm_export (firm_id)
    where status in ('queued', 'running');
create index firm_export_firm on firm_export (firm_id, created_at desc);

create table firm_export_client (
    firm_id     uuid not null,
    export_id   uuid not null references firm_export (id) on delete cascade,
    client_id   uuid not null,
    position    integer not null check (position >= 0),
    done_at     timestamptz,
    file_count  integer check (file_count is null or file_count >= 0),
    bytes       bigint check (bytes is null or bytes >= 0),
    primary key (firm_id, export_id, client_id)
);
create index firm_export_client_order on firm_export_client (firm_id, export_id, position);
"""

SWEEP = """
create policy firm_export_sweep on firm_export for select
    using (current_setting('app.sweep', true) = 'firm_export');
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
    op.execute(TABLES)
    for table in ("firm_export", "firm_export_client"):
        op.execute(policy(table))
    op.execute(SWEEP)


def downgrade() -> None:
    # the jobs are ids and counts only (their policies go with them); an archive still under
    # firm-exports/ in the object store is no longer expired by the worker after this
    # contract: downgrade only; removes the two tables this migration created
    op.execute("drop table if exists firm_export_client")
    # contract: downgrade only; removes the two tables this migration created
    op.execute("drop table if exists firm_export")
