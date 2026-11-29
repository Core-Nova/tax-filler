-- Transactional outbox (libs/messaging JdbcOutboxStore), PV08: admin-service writes the record of every access decision
-- (`audit.decision.v1`) here and the relay publishes it to the AUDIT stream. Ids and codes only, never a value.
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
