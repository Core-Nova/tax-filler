-- V48 (ADR 0007): the deletion of a firm or of one client group. The trail is evidence and stays for its legal period
-- (records hold ids and codes only); audit-service answers and confirms like every other service and says what it keeps.
-- scope_erasure is libs/records ErasureSchema: which deletions were announced, with times and counts. There is no trigger
-- on decision_record: a record that arrives after the deletion is evidence of access that happened before it.
-- outbox_event is the transactional outbox of libs/messaging, for the answers and confirmations.
-- Expand only: new tables, the previous release ignores them.
create table scope_erasure (
    request_id      uuid primary key,
    firm_id         uuid not null,
    client_id       uuid,
    recorded_at     timestamptz not null,
    next_attempt_at timestamptz not null,
    attempts        integer not null default 0,
    last_error      text,
    deleted         jsonb not null default '{}',
    kept            jsonb not null default '[]',
    completed_at    timestamptz
);
create index scope_erasure_scope on scope_erasure (firm_id, client_id);
create index scope_erasure_due on scope_erasure (next_attempt_at) where completed_at is null;

create table outbox_event (
    id              uuid primary key,
    subject         text not null,
    payload         jsonb not null,
    created_at      timestamptz not null default now(),
    published_at    timestamptz,
    attempts        integer not null default 0,
    next_attempt_at timestamptz not null default now()
);
create index outbox_event_pending on outbox_event (created_at, id) where published_at is null;
