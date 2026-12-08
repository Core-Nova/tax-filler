-- work-service (AX07, slice A): jobs, tasks and checklists per job on the record pattern of libs/records. Every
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

-- The record tables share one shape: the record's own fields are `data` (the contract's *Data schema, validated by the
-- service), `client_id` is the client group the record belongs to (practice-service's id; null for a task of no
-- client, which is firm-wide), and `label` is the text the list's `q` and `sort=name` use. Ids, codes, dates and short
-- titles only; never copied into history lines, events or logs.
create table job (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('waiting','in_progress','review','client_approval','ready_to_file','filed','invoiced')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'title', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index job_firm on job (firm_id, status, created_at desc);
create index job_client on job (firm_id, client_id);
-- One job per engagement and period (a signed proposal or a template asking twice makes one job).
create unique index job_engagement_period on job (firm_id, (data ->> 'engagementId'), (coalesce(data ->> 'period', '')))
    where data ? 'engagementId';

create table task (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('open','in_progress','done','cancelled')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'title', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index task_firm on task (firm_id, status, created_at desc);
create index task_job on task (firm_id, (data ->> 'jobId'));

-- The checklist of a job: its steps with who ticked them, versioned on its own (ETag of /v1/checklists/{jobId}).
create table job_checklist (
    job_id     uuid primary key references job (id) on delete cascade,
    firm_id    uuid not null,
    version    integer not null check (version >= 1),
    items      jsonb not null default '[]',
    updated_at timestamptz not null
);

-- Events and commands already handled (a redelivered proposal.signed or create_from_template makes nothing twice).
create table consumed_event (
    firm_id     uuid not null,
    event_id    uuid not null,
    subject     text not null,
    consumed_at timestamptz not null,
    primary key (firm_id, event_id)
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

alter table job enable row level security;
alter table job force row level security;
create policy job_firm on job
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table task enable row level security;
alter table task force row level security;
create policy task_firm on task
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table job_checklist enable row level security;
alter table job_checklist force row level security;
create policy job_checklist_firm on job_checklist
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table consumed_event enable row level security;
alter table consumed_event force row level security;
create policy consumed_event_firm on consumed_event
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
