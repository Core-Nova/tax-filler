"""Firm files (AX11): the files a firm keeps per client group and entity, with the record
pattern's tables (libs/records RecordsSchema: record_activity, idempotency_key, client_access,
member_status, portal_access) and forced row-level security on firm_id for every one of them.

Revision ID: 0004
Revises: 0003
"""

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

FIRM_TABLES = (
    "firm_file",
    "record_activity",
    "idempotency_key",
    "client_access",
    "member_status",
    "portal_access",
)

TABLES = """
create table firm_file (
    id              uuid primary key,
    firm_id         uuid not null,
    client_id       uuid not null,
    entity_id       uuid,
    year            integer not null check (year between 2000 and 2100),
    kind            text,
    period          text check (period is null or length(period) <= 20),
    name            text not null check (length(name) between 1 and 200),
    source          text not null,
    status          text not null,
    version         integer not null default 1 check (version > 0),
    content_type    text not null,
    size            bigint not null check (size > 0),
    page_count      integer,
    storage_key     text not null,
    shared          boolean not null default false,
    note            text check (note is null or length(note) <= 500),
    request_id      uuid,
    request_item_id uuid,
    uploaded_by     text not null,
    failure_reason  text,
    locked_at       timestamptz,
    deleted_at      timestamptz,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);
create index firm_file_folder on firm_file (firm_id, client_id, entity_id, year, kind);
create index firm_file_recent on firm_file (firm_id, created_at desc, id desc);

create table record_activity (
    id          uuid primary key,
    firm_id     uuid not null,
    record_type text not null,
    record_id   uuid not null,
    at          timestamptz not null,
    actor_id    text not null,
    kind        text not null check (kind in
                ('created','edited','transition','deleted','restored','comment','system')),
    from_status text,
    to_status   text,
    changes     text[] not null default '{}',
    note        text check (note is null or length(note) <= 500)
);
create index record_activity_record
    on record_activity (firm_id, record_type, record_id, at desc, id desc);

create table idempotency_key (
    firm_id      uuid not null,
    key          uuid not null,
    request_hash text not null,
    status       integer not null,
    body         text not null,
    created_at   timestamptz not null,
    primary key (firm_id, key)
);

create table client_access (
    firm_id    uuid not null,
    client_id  uuid not null,
    restricted boolean not null,
    members    text[] not null default '{}',
    primary key (firm_id, client_id)
);

create table member_status (
    firm_id    uuid not null,
    member_sub text not null,
    active     boolean not null,
    primary key (firm_id, member_sub)
);

create table portal_access (
    firm_id     uuid not null,
    access_id   uuid not null,
    account_sub text not null,
    client_id   uuid not null,
    rights      text[] not null default '{}',
    entity_ids  text[] not null default '{}',
    primary key (firm_id, access_id)
);
create index portal_access_account on portal_access (firm_id, account_sub, client_id);
"""


def row_level_security(table: str) -> str:
    """Same policy as libs/records RecordsSchema.rowLevelSecurity: no firm bound, no rows."""
    return f"""
alter table {table} enable row level security;
alter table {table} force row level security;
create policy {table}_firm on {table}
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
"""


def upgrade() -> None:
    op.execute(TABLES)
    for table in FIRM_TABLES:
        op.execute(row_level_security(table))
