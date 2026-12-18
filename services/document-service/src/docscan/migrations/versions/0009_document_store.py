"""Document store (AF11): the document status (new, processed, archived), versions of a file, the
per member last-visit marker per client and entity, and the bin sweep's view of the bin.

Expand only: new columns have defaults, new tables, nothing existing is read differently or dropped.
``firm_file.revision`` is the number of the version the row holds (its bytes are ``storage_key``);
``firm_file_version`` holds the versions that were replaced and the one being uploaded. Forced
row-level security on ``firm_id`` for both new tables (0004); the extra select policy lets the
purge sweep (``app.sweep = 'bin'``) find the firms that have files in the bin, and nothing else.

Revision ID: 0009
Revises: 0008
"""

from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

COLUMNS = """
alter table firm_file
    add column doc_status  text not null default 'new'
        check (doc_status in ('new', 'processed', 'archived')),
    add column archived_at timestamptz,
    add column revision    integer not null default 1 check (revision > 0),
    add column revision_by text,
    add column revision_at timestamptz;
update firm_file set doc_status = 'processed' where status in ('reviewed', 'booked');
create index firm_file_bin on firm_file (deleted_at) where deleted_at is not null;
create index firm_file_period on firm_file (firm_id, client_id, period);
"""

TABLES = """
create table firm_file_version (
    firm_id      uuid not null,
    file_id      uuid not null references firm_file (id) on delete cascade,
    number       integer not null check (number > 0),
    status       text not null check (status in ('uploading', 'replaced', 'rejected')),
    name         text not null,
    content_type text not null,
    size         bigint not null check (size > 0),
    page_count   integer,
    storage_key  text not null,
    uploaded_by  text not null,
    created_at   timestamptz not null default now(),
    replaced_at  timestamptz,
    primary key (file_id, number)
);
create index firm_file_version_firm on firm_file_version (firm_id, file_id);

create table file_visit (
    firm_id     uuid not null,
    member_sub  text not null,
    client_id   uuid not null,
    entity_key  uuid not null,
    visited_at  timestamptz not null,
    primary key (firm_id, member_sub, client_id, entity_key)
);
"""

SWEEP = """
create policy firm_file_bin_sweep on firm_file for select
    using (deleted_at is not null and current_setting('app.sweep', true) = 'bin');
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
    for table in ("firm_file_version", "file_visit"):
        op.execute(policy(table))
    op.execute(SWEEP)
