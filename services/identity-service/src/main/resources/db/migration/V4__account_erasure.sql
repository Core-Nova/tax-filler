-- M14 account erasure. A deleted account keeps only its id and the deletion time: the email is replaced by
-- a tombstone (`deleted:<id>`), the password hash by an unusable value, and every row that hangs off the
-- account (links, consents, second factor, roles) is removed. Only adds columns and tables.
alter table app_user add column deleted_at timestamptz;

-- Transactional outbox (libs/messaging JdbcOutboxStore): `user.deleted` is written in the transaction that
-- deletes the account and relayed to NATS afterwards. Payloads hold ids and timestamps only.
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

-- Which service confirmed (`user.erasure_completed`) that it holds nothing of a deleted account any more.
create table user_erasure (
    user_id      uuid not null references app_user (id),
    service      text not null,
    confirmed_at timestamptz not null,
    primary key (user_id, service)
);
