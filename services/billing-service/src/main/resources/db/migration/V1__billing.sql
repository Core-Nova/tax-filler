-- billing-service (AX10, slice A): the firm invoicing module on the record pattern of libs/records (invoices and credit
-- notes, the per-firm number series, extra work). Every firm-owned table has firm_id and forced row-level security on
-- it: a transaction sees only the firm it bound with FirmScope.bind (app.firm_id), and nothing when none is bound.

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

-- An invoice or credit note of a client group: `data` is the contract's InvoiceData (lines with their amounts, totals,
-- currency, number and dates). `client_id` is the client group (practice-service's id). The number is given on issue.
create table invoice (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('draft','issued','partial','paid','overdue','credited')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index invoice_firm on invoice (firm_id, status, created_at desc);
create index invoice_client on invoice (firm_id, client_id);
-- a number is used once per firm [verify]: the series below hands them out, this index refuses a second use
create unique index invoice_number on invoice (firm_id, (data ->> 'number')) where data ? 'number';

-- The firm's invoice number series: the last number given. Issuing takes the next one with the row locked in the
-- transaction of the issue, so concurrent issues wait for each other and a rolled-back issue leaves no gap.
create table invoice_number_series (
    firm_id     uuid primary key,
    last_number bigint not null check (last_number >= 0 and last_number <= 9999999999)
);

-- Billable extra work of a client group (ExtraWorkData): open, billed by an issued invoice, or written off.
create table extra_work (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('open','billed','written_off')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index extra_work_firm on extra_work (firm_id, status, created_at desc);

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

alter table invoice enable row level security;
alter table invoice force row level security;
create policy invoice_firm on invoice
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table invoice_number_series enable row level security;
alter table invoice_number_series force row level security;
create policy invoice_number_series_firm on invoice_number_series
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table extra_work enable row level security;
alter table extra_work force row level security;
create policy extra_work_firm on extra_work
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
