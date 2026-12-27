-- accounting-service (TX09): the bookkeeping data a firm keeps for its client entities (accounting profile, VAT ledgers,
-- VAT months and what they were closed with) on the record pattern of libs/records. Every firm-owned table has firm_id
-- and forced row-level security on it: a transaction sees only the firm it bound with FirmScope.bind (app.firm_id), and
-- nothing when none is bound. Partner names and numbers can be personal data: never in events, history lines or logs.

-- libs/records RecordsSchema.TABLES: history, idempotency keys and the client_access / member_status projection.
create table record_activity (
    id          uuid primary key,
    firm_id     uuid not null,
    record_type text not null,
    record_id   uuid not null,
    at          timestamptz not null,
    actor_id    text not null,
    kind        text not null check (kind in ('created','edited','transition','deleted','restored','comment','system')),
    from_status text,
    to_status   text,
    changes     text[] not null default '{}',
    note        text check (note is null or length(note) <= 500)
);
create index record_activity_record on record_activity (firm_id, record_type, record_id, at desc, id desc);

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

-- libs/records RecordsSchema.PORTAL_TABLES: portal contacts' access, from practice.portal.access_changed.v1.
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

-- What practice-service last reported about a client group (practice.client.status_changed.v1): `former` starts the
-- retention clock. `since` is the event time; an older or repeated event changes nothing.
create table client_status (
    firm_id   uuid not null,
    client_id uuid not null,
    status    text not null,
    since     timestamptz not null,
    primary key (firm_id, client_id)
);

-- The firm's own choices for its bookkeeping, one row per firm; no row means the defaults (a second person approves).
create table accounting_setting (
    firm_id          uuid primary key,
    version          integer not null check (version >= 1),
    require_approval boolean not null,
    updated_at       timestamptz not null,
    updated_by       text not null
);

-- The accounting profile of one client entity (practice-service's entity id): `data` holds the dated facts of
-- ProfileData (VAT registrations, VAT settings, coefficients, branches, representatives, payroll facts, company years).
create table accounting_profile (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('active','archived')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    unique (firm_id, entity_id)
);
create index accounting_profile_client on accounting_profile (firm_id, client_id);

-- One VAT month of an entity. `data` is VatPeriodData: who checked, approved, closed and filed, the cells a person
-- enters, the incoming number, the last reopening reason and the number of closes.
create table vat_period (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    period     text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('open','checked','approved','closed','filed')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    unique (firm_id, entity_id, period)
);
create index vat_period_list on vat_period (firm_id, period desc, id);
create index vat_period_client on vat_period (firm_id, client_id, period desc);

-- An import of files another program made: the checksum of the package keeps it from being read twice into one month.
create table vat_import (
    id         uuid primary key,
    firm_id    uuid not null,
    period_id  uuid not null references vat_period (id) on delete cascade,
    checksum   text not null,
    files      text[] not null,
    entries    integer not null,
    findings   jsonb not null,
    declared   jsonb not null,
    created_at timestamptz not null,
    created_by text not null,
    unique (firm_id, period_id, checksum)
);

-- One document in a VAT ledger. `amounts` holds decimal strings by printed ledger column; the columns themselves are the
-- rule pack's (tax-engine vat/layout). number_key and partner_key are the normalised forms duplicates are found by.
create table vat_entry (
    id               uuid primary key,
    firm_id          uuid not null,
    client_id        uuid not null,
    entity_id        uuid not null,
    period_id        uuid not null references vat_period (id) on delete cascade,
    version          integer not null check (version >= 1),
    status           text not null check (status in ('draft','ready','excluded')),
    ledger           text not null check (ledger in ('sales','purchases')),
    source           text not null check (source in ('typed','document','import')),
    document_type    text not null,
    document_number  text not null,
    document_date    date,
    tax_event_date   date,
    branch           integer check (branch between 0 and 9999),
    partner_id       text,
    partner_name     text,
    subject          text,
    operation_kind   text,
    expense_kind     text,
    amounts          jsonb not null,
    source_id        uuid,
    source_version   integer,
    import_id        uuid references vat_import (id) on delete set null,
    needs_person     text[] not null default '{}',
    accept_duplicate boolean not null default false,
    order_no         integer,
    number_key       text not null,
    partner_key      text not null,
    created_at       timestamptz not null,
    updated_at       timestamptz not null,
    created_by       text not null,
    check ((source = 'document') = (source_id is not null)),
    check ((source_id is null) = (source_version is null))
);
create index vat_entry_period on vat_entry (firm_id, period_id, ledger, document_date, id);
create index vat_entry_duplicate on vat_entry (firm_id, entity_id, ledger, document_type, number_key, partner_key);
create index vat_entry_client on vat_entry (firm_id, client_id, created_at desc);
create index vat_entry_source on vat_entry (firm_id, source_id) where source_id is not null;

-- What a month was closed with: the computed return as tax-engine answered it, the pack it was computed with and a
-- checksum over the return and the files. One row per close, never changed; a reopened month keeps its earlier ones.
create table vat_snapshot (
    id            uuid primary key,
    firm_id       uuid not null,
    period_id     uuid not null references vat_period (id) on delete cascade,
    revision      integer not null check (revision >= 1),
    pack_version  text not null,
    pack_checksum text not null,
    currency      text not null,
    carried_after numeric(18, 2) not null,
    result        jsonb not null,
    checksum      text not null,
    closed_at     timestamptz not null,
    closed_by     text not null,
    unique (firm_id, period_id, revision)
);

create table vat_snapshot_file (
    firm_id     uuid not null,
    snapshot_id uuid not null references vat_snapshot (id) on delete cascade,
    name        text not null,
    records     integer not null,
    sha256      text not null,
    content     bytea not null,
    primary key (firm_id, snapshot_id, name)
);

-- Events and access decision records, written in the transaction of the change and published by the relay. Not
-- firm-scoped: the relay publishes every firm's rows, and the payloads carry ids and codes only.
create table outbox_event (
    id              uuid primary key,
    subject         text not null,
    payload         jsonb not null,
    created_at      timestamptz not null default now(),
    published_at    timestamptz,
    attempts        integer not null default 0,
    next_attempt_at timestamptz not null default now()
);
create index outbox_event_due on outbox_event (next_attempt_at) where published_at is null;

-- RecordsSchema.rowLevelSecurity for every firm-owned table.
alter table record_activity enable row level security;
alter table record_activity force row level security;
create policy record_activity_firm on record_activity
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table idempotency_key enable row level security;
alter table idempotency_key force row level security;
create policy idempotency_key_firm on idempotency_key
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table client_access enable row level security;
alter table client_access force row level security;
create policy client_access_firm on client_access
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table member_status enable row level security;
alter table member_status force row level security;
create policy member_status_firm on member_status
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table portal_access enable row level security;
alter table portal_access force row level security;
create policy portal_access_firm on portal_access
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table client_status enable row level security;
alter table client_status force row level security;
create policy client_status_firm on client_status
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table accounting_setting enable row level security;
alter table accounting_setting force row level security;
create policy accounting_setting_firm on accounting_setting
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table accounting_profile enable row level security;
alter table accounting_profile force row level security;
create policy accounting_profile_firm on accounting_profile
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table vat_period enable row level security;
alter table vat_period force row level security;
create policy vat_period_firm on vat_period
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table vat_import enable row level security;
alter table vat_import force row level security;
create policy vat_import_firm on vat_import
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table vat_entry enable row level security;
alter table vat_entry force row level security;
create policy vat_entry_firm on vat_entry
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table vat_snapshot enable row level security;
alter table vat_snapshot force row level security;
create policy vat_snapshot_firm on vat_snapshot
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table vat_snapshot_file enable row level security;
alter table vat_snapshot_file force row level security;
create policy vat_snapshot_file_firm on vat_snapshot_file
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
