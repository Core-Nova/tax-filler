-- practice-service (AX06, slice A): client groups, entities, contacts with roles, pinned facts and assignments on the
-- record pattern of libs/records. Every firm-owned table has firm_id and forced row-level security on it: a
-- transaction sees only the firm it bound with FirmScope.bind (app.firm_id), and nothing when none is bound.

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

-- The record tables share one shape: the record's own fields are `data` (the contract's *Data schema, validated by the
-- service), `client_id` is the client group the record belongs to (a client group's own id for client_group), and
-- `label` is the text the list's `q` and `sort=name` use. Personal data (names, e-mail, phone) stays in `data`; it is
-- never copied into history lines, events or logs.
create table client_group (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null check (client_id = id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('prospect','client','leaving','former')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'name', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index client_group_firm on client_group (firm_id, status, created_at desc);

create table entity (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null references client_group (id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('active','dormant','closed')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'name', '') || ' ' || coalesce(data ->> 'registerId', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index entity_client on entity (firm_id, client_id);

-- Contact roles (per entity or the whole group) live in data.roles and are matched with jsonb containment.
create table contact (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null references client_group (id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('active','inactive')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'name', '') || ' ' || coalesce(data ->> 'email', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index contact_client on contact (firm_id, client_id);
create index contact_roles on contact using gin ((data -> 'roles') jsonb_path_ops);

create table fact (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null references client_group (id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('pinned')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'text', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index fact_client on fact (firm_id, client_id);

-- One assignment per client group: lead, backup, team (account ids) and whether the client is restricted.
create table assignment (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null references client_group (id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('active')),
    data       jsonb not null,
    label      text generated always as ('') stored,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    unique (firm_id, client_id)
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

alter table client_group enable row level security;
alter table client_group force row level security;
create policy client_group_firm on client_group
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table entity enable row level security;
alter table entity force row level security;
create policy entity_firm on entity
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table contact enable row level security;
alter table contact force row level security;
create policy contact_firm on contact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table fact enable row level security;
alter table fact force row level security;
create policy fact_firm on fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table assignment enable row level security;
alter table assignment force row level security;
create policy assignment_firm on assignment
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
