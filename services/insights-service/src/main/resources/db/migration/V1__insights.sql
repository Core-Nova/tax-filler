-- insights-service (AX12, slice A): the firm workspace's read models, fed by events and rebuildable from them. Every
-- firm-owned table has firm_id and forced row-level security on it: a transaction sees only the firm it bound with
-- FirmScope.bind (app.firm_id), and nothing when none is bound.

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

-- The read models (design "Firm workspace architecture", data model): ids, codes, states, dates and counts only, fed
-- by the firm events and rebuildable from them. Every row keeps `updated_at`, the `occurredAt` of the newest event it
-- reflects: an older or repeated event (redelivery, replay) changes nothing.

-- A job of work-service: client group, status, preparer and reviewer (account ids) and due date.
create table job_fact (
    firm_id     uuid not null,
    job_id      uuid not null,
    client_id   uuid,
    status      text not null,
    preparer_id text,
    reviewer_id text,
    due         date,
    updated_at  timestamptz not null,
    primary key (firm_id, job_id)
);
create index job_fact_preparer on job_fact (firm_id, preparer_id);
create index job_fact_reviewer on job_fact (firm_id, reviewer_id);

-- A deadline of work-service that is due soon or was missed (its scheduler's events).
create table deadline_fact (
    firm_id     uuid not null,
    deadline_id uuid not null,
    job_id      uuid,
    client_id   uuid,
    state       text not null check (state in ('due_soon', 'missed')),
    days        integer not null,
    due         date not null,
    updated_at  timestamptz not null,
    primary key (firm_id, deadline_id)
);

-- A firm invoice of billing-service: its client group and payment state (never an amount; events carry none).
create table invoice_fact (
    firm_id      uuid not null,
    invoice_id   uuid not null,
    client_id    uuid not null,
    status       text not null check (status in ('issued', 'paid', 'overdue', 'credited')),
    days_overdue integer,
    updated_at   timestamptz not null,
    primary key (firm_id, invoice_id)
);

-- A member's ISO week of time (work-service's timesheets): submitted or approved, with the week's minutes when known.
create table time_fact (
    firm_id    uuid not null,
    member_id  text not null,
    week       text not null,
    state      text not null check (state in ('submitted', 'approved')),
    minutes    integer,
    updated_at timestamptz not null,
    primary key (firm_id, member_id, week)
);

-- Other things a member's day shows: client approvals asked for (member = who asked), AML files (compliance) and
-- expiring powers of attorney and КЕП (practice). `due` is the date the item falls on, when it has one.
create table today_item (
    firm_id    uuid not null,
    kind       text not null check (kind in ('approval', 'aml', 'poa', 'kep')),
    ref_id     uuid not null,
    client_id  uuid,
    member_id  text,
    state      text not null,
    due        date,
    updated_at timestamptz not null,
    primary key (firm_id, kind, ref_id)
);
create index today_item_member on today_item (firm_id, kind, member_id);

-- When the firm's read models last took in an event (the Today page's `asOf`).
create table projection_state (
    firm_id       uuid primary key,
    last_event_at timestamptz not null
);

-- Access decision records (audit.decision.v1), written in the transaction of the decision and published by the relay.
-- Not firm-scoped: the relay publishes every firm's rows, and the payloads carry ids and codes only.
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

alter table job_fact enable row level security;
alter table job_fact force row level security;
create policy job_fact_firm on job_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table deadline_fact enable row level security;
alter table deadline_fact force row level security;
create policy deadline_fact_firm on deadline_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table invoice_fact enable row level security;
alter table invoice_fact force row level security;
create policy invoice_fact_firm on invoice_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table time_fact enable row level security;
alter table time_fact force row level security;
create policy time_fact_firm on time_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table today_item enable row level security;
alter table today_item force row level security;
create policy today_item_firm on today_item
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table projection_state enable row level security;
alter table projection_state force row level security;
create policy projection_state_firm on projection_state
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
