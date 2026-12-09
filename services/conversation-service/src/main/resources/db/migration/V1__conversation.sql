-- conversation-service (AX08, slice A): mailboxes, inbound e-mail and triage items on the record pattern of
-- libs/records, plus the threads and messages inbound mail makes (their routes come with slice B). Every firm-owned
-- table has firm_id and forced row-level security on it: a transaction sees only the firm it bound with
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

-- The record tables share one shape: the record's own fields are `data` (the contract's *Data schema without its
-- personal fields), `client_id` is the client group the record belongs to (practice-service's id; null while it has
-- none), and `label` is the text the list's `q` and `sort=name` use: a mailbox's address, a triage item's sender index
-- (an HMAC of the address, never the address). Subjects, addresses and bodies are never stored here: they are sealed
-- in sealed_content.
create table mailbox (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('setup','testing','live','paused')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'address', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index mailbox_firm on mailbox (firm_id, status, created_at desc);
create unique index mailbox_address on mailbox (firm_id, lower(data ->> 'address'));

create table triage_item (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('new','assigned','snoozed','done')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'senderIndex', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index triage_item_firm on triage_item (firm_id, status, created_at);
create index triage_item_snoozed on triage_item (((data ->> 'snoozedUntil'))) where status = 'snoozed';

create table thread (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('open','archived')),
    data       jsonb not null,
    label      text not null default '',
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index thread_firm on thread (firm_id, status, created_at desc);

create table message (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('received','read','sent')),
    data       jsonb not null,
    label      text not null default '',
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index message_thread on message (firm_id, (data ->> 'threadId'), created_at);

-- The personal fields of a record (subject, addresses, body), as one JSON object sealed with AES-256-GCM under the
-- body key (associated data: firm, type and id). Never logged, never in events or history lines.
create table sealed_content (
    firm_id     uuid not null,
    record_type text not null,
    record_id   uuid not null,
    key_id      text not null,
    payload     text not null,
    primary key (firm_id, record_type, record_id)
);

-- The per-mailbox inbound token, as its SHA-256 only: the token itself is shown once, when the mailbox is made.
create table mailbox_token (
    token_hash text primary key,
    firm_id    uuid not null,
    mailbox_id uuid not null references mailbox (id) on delete cascade
);
create index mailbox_token_mailbox on mailbox_token (firm_id, mailbox_id);

-- Provider messages taken in, by the provider's id: a repeat makes nothing. Attachments are the provider's references
-- (document-service takes the bytes later); no address, subject or text here.
create table inbound_message (
    firm_id             uuid not null,
    provider_message_id text not null,
    mailbox_id          uuid not null,
    thread_id           uuid not null,
    message_id          uuid not null,
    triage_item_id      uuid not null,
    attachments         jsonb not null default '[]',
    received_at         timestamptz not null,
    primary key (firm_id, provider_message_id)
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

alter table mailbox enable row level security;
alter table mailbox force row level security;
create policy mailbox_firm on mailbox
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table triage_item enable row level security;
alter table triage_item force row level security;
create policy triage_item_firm on triage_item
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table thread enable row level security;
alter table thread force row level security;
create policy thread_firm on thread
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table message enable row level security;
alter table message force row level security;
create policy message_firm on message
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table sealed_content enable row level security;
alter table sealed_content force row level security;
create policy sealed_content_firm on sealed_content
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table mailbox_token enable row level security;
alter table mailbox_token force row level security;
create policy mailbox_token_firm on mailbox_token
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table inbound_message enable row level security;
alter table inbound_message force row level security;
create policy inbound_message_firm on inbound_message
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- The inbound webhook carries no firm token: after the provider's signature is verified, the service names the hash
-- of the path token (app.inbound_token, transaction-local) and may read that one row to learn the firm and mailbox,
-- then binds the firm as usual. Nothing else is visible that way, and nothing can be written.
create policy mailbox_token_inbound on mailbox_token for select
    using (token_hash = nullif(current_setting('app.inbound_token', true), ''));

-- The snooze sweep (app.sweep = 'snooze', transaction-local) may read which items are snoozed, across firms, to wake
-- each in a transaction bound to its own firm. Ids and the time only are read that way; nothing can be written.
create policy triage_item_sweep on triage_item for select
    using (status = 'snoozed' and current_setting('app.sweep', true) = 'snooze');
