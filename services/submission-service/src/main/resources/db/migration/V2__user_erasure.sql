-- M14 erasure of a deleted account. Preparations stay immutable: an update or a truncate is always refused,
-- and a delete only on the erase path, which sets the transaction-local `submission.erase = 'on'`
-- (`select set_config('submission.erase', 'on', true)`) before deleting a taxpayer's rows.
create or replace function preparation_immutable() returns trigger as $$
begin
    if tg_op = 'DELETE' and current_setting('submission.erase', true) = 'on' then
        return old;
    end if;
    raise exception 'preparation rows are immutable' using errcode = 'restrict_violation';
end;
$$ language plpgsql;

-- Accounts whose preparations were erased: the user id and the time only. Makes the erasure idempotent
-- (the confirmation is written to the outbox once).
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
