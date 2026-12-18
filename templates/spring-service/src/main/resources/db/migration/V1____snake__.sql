-- __name__, first migration (made from templates/spring-service). Applied files are never edited: change the schema
-- in V2, V3, ... and follow "Expand then contract" (docs/engineering/code-guidelines.md section 8).

-- The template's example record: a person's own notes. Ids and the person's own text only; never logged.
create table note (
    id         uuid        primary key,
    owner_id   text        not null,
    label      text        not null check (length(label) between 1 and 200),
    created_at timestamptz not null
);
create index note_owner on note (owner_id, created_at desc);

-- Row-level security, forced so it binds the table owner too (the local setup has one role per database, and it owns
-- the database): a transaction sees only the rows of the person it is bound to (`app.owner_id`, set transaction-local
-- by JdbcNoteRepository). No owner bound, no rows. A firm-owned table uses `app.firm_id` instead (libs/records
-- RecordsSchema.rowLevelSecurity).
alter table note enable row level security;
alter table note force row level security;
create policy note_owner on note
    using (owner_id = nullif(current_setting('app.owner_id', true), ''))
    with check (owner_id = nullif(current_setting('app.owner_id', true), ''));

-- Access decision records (audit.decision.v1), written in a transaction of their own and published by the relay.
-- Not owner-scoped: the relay publishes every person's rows, and the payloads carry ids and codes only.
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
