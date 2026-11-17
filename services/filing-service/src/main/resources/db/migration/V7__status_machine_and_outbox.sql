-- I12: the full status set of the machine (SKILL.md). Existing rows keep their values.
alter table tax_case drop constraint if exists tax_case_status_check;
alter table tax_case add constraint tax_case_status_check
    check (status in ('in_progress', 'ready_for_review', 'prepared', 'awaiting_client_approval', 'approved',
                      'filing', 'filed', 'correcting', 'closed', 'abandoned'));

-- I15: transactional outbox. A row is written in the transaction of the change it announces; the relay
-- publishes it to NATS with the row id as the message id. A payload holds ids, statuses and counts only:
-- never answers, amounts or personal values.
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
