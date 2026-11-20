-- M14: accounts whose message log was erased after `user.deleted` (user id and time only). Makes the
-- erasure idempotent: the confirmation is written to the outbox once.
create table erased_user (
    user_id   uuid primary key,
    erased_at timestamptz not null
);

-- Transactional outbox (libs/messaging JdbcOutboxStore) for `user.erasure_completed`. Ids and timestamps only.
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
