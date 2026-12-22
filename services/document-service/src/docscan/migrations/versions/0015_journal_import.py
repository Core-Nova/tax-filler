"""Journal import (AF41, flag ``firm.journal_import``): a per-client account mapping and journal
imports in two steps (a preview, then a member's confirmation).

Expand only: four new tables. ``account_mapping`` holds one versioned mapping per client group and
entity (``entity_key`` is the entity, or the nil UUID for the client group as a whole) and
``account_mapping_row`` its rows (opaque account codes, never a chart of accounts).
``journal_import`` is one import (``preview`` or ``confirmed``) with its counts, total and date
range; ``journal_import_line`` its lines with the source accounts and, once confirmed, the mapped
ones.
Amounts are NUMERIC, never float. A file (sha256) is confirmed at most once per client group and
entity (partial unique index). A confirmed import and a mapped line never change (triggers). Forced
row-level security on ``firm_id`` for all four (0004); the extra select policy lets the worker's
clean-up (``app.sweep = 'journal_preview'``) find the previews of every firm, and nothing else.

Revision ID: 0015
Revises: 0014
"""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None

TABLES = """
create table account_mapping (
    firm_id     uuid not null,
    client_id   uuid not null,
    entity_key  uuid not null,
    entity_id   uuid,
    version     integer not null check (version >= 1),
    row_count   integer not null check (row_count >= 0),
    updated_by  text not null,
    updated_at  timestamptz not null,
    primary key (firm_id, client_id, entity_key)
);

create table account_mapping_row (
    firm_id         uuid not null,
    client_id       uuid not null,
    entity_key      uuid not null,
    source_account  text not null check (char_length(source_account) between 1 and 32),
    target_account  text not null check (char_length(target_account) between 1 and 32),
    label           text check (label is null or char_length(label) <= 100),
    primary key (firm_id, client_id, entity_key, source_account),
    foreign key (firm_id, client_id, entity_key)
        references account_mapping (firm_id, client_id, entity_key) on delete cascade
);

create table journal_import (
    id               uuid primary key,
    firm_id          uuid not null,
    client_id        uuid not null,
    entity_key       uuid not null,
    entity_id        uuid,
    status           text not null check (status in ('preview', 'confirmed')),
    layout           text not null,
    sha256           text not null check (char_length(sha256) = 64),
    size             integer not null check (size >= 0),
    line_count       integer not null check (line_count > 0),
    currency         text not null check (currency ~ '^[A-Z]{3}$'),
    total            numeric(20, 2) not null check (total > 0),
    date_from        date not null,
    date_to          date not null,
    account_count    integer not null check (account_count > 0),
    unmapped         text[] not null default '{}',
    mapping_version  integer,
    created_by       text not null,
    created_at       timestamptz not null,
    expires_at       timestamptz,
    confirmed_by     text,
    confirmed_at     timestamptz,
    check (date_from <= date_to),
    check ((status = 'preview') = (expires_at is not null)),
    check ((status = 'confirmed') = (confirmed_at is not null))
);
create unique index journal_import_booked_file
    on journal_import (firm_id, client_id, entity_key, sha256) where status = 'confirmed';
create index journal_import_client
    on journal_import (firm_id, client_id, entity_key, created_at desc, id desc);
create index journal_import_expiry on journal_import (expires_at) where status = 'preview';

create table journal_import_line (
    firm_id           uuid not null,
    import_id         uuid not null references journal_import (id) on delete cascade,
    line_no           integer not null check (line_no >= 1),
    file_row          integer not null check (file_row >= 2),
    entry_date        date not null,
    document_number   text not null,
    debit_account     text not null,
    credit_account    text not null,
    debit_target      text,
    credit_target     text,
    amount            numeric(17, 2) not null check (amount > 0),
    currency          text not null,
    counterparty_eik  text,
    description       text,
    primary key (firm_id, import_id, line_no),
    check ((debit_target is null) = (credit_target is null))
);
"""

IMMUTABLE = """
create function journal_import_frozen() returns trigger language plpgsql as $$
begin
    if old.status = 'confirmed' then
        raise exception 'a confirmed journal import never changes'
            using errcode = 'check_violation';
    end if;
    return new;
end $$;
create trigger journal_import_frozen before update on journal_import
    for each row execute function journal_import_frozen();

create function journal_import_line_frozen() returns trigger language plpgsql as $$
begin
    if old.debit_target is not null then
        raise exception 'a mapped journal line never changes' using errcode = 'check_violation';
    end if;
    return new;
end $$;
create trigger journal_import_line_frozen before update on journal_import_line
    for each row execute function journal_import_line_frozen();
"""

SWEEP = """
create policy journal_import_sweep on journal_import for select
    using (status = 'preview' and current_setting('app.sweep', true) = 'journal_preview');
"""

ALL = ("account_mapping", "account_mapping_row", "journal_import", "journal_import_line")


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
    op.execute(IMMUTABLE)
    for table in ALL:
        op.execute(policy(table))
    op.execute(SWEEP)


def downgrade() -> None:
    # contract: downgrade only; removes the four tables and two functions this migration created
    op.execute("drop table if exists journal_import_line")
    # contract: downgrade only; removes the four tables and two functions this migration created
    op.execute("drop table if exists journal_import")
    # contract: downgrade only; removes the four tables and two functions this migration created
    op.execute("drop table if exists account_mapping_row")
    # contract: downgrade only; removes the four tables and two functions this migration created
    op.execute("drop table if exists account_mapping")
    op.execute("drop function if exists journal_import_line_frozen()")
    op.execute("drop function if exists journal_import_frozen()")
