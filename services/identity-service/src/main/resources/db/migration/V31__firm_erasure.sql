-- V48 (ADR 0007): the deletion of a whole firm and of one client group, asked for by a partner and confirmed a second time.
--
-- firm_erasure_request  one request and where it stands. Ids, codes and times only; it stays after the deletion as the
--   record of who asked and when (the ids of deleted accounts lead to nobody).
--   status      requested -> waiting (confirmed; the waiting time runs) -> started (announced, services delete) -> completed;
--               cancelled by a partner before it started, expired when nobody confirmed it
--   handover    received: the partner says the firm has its export; declined: it wants none (addendum 10.1)
--   not_before  the end of the waiting time
--   round       how often the services were asked whether anything stands against it; asked_at when last
-- firm_erasure_service  what each service answered (reasons: empty means nothing stands against it) and confirmed
--   (counts of what it deleted, what it keeps). A service without a row, or without confirmed_at, is missing.
-- firm.deleted_at       the firm row stays as an empty shell, because contract acceptances and people's own grants name it.
-- portal_contact.client_id  the client group of the access, from practice.portal.access_changed.v1; null in older rows.
-- The rest is libs/records ErasureSchema.TABLES, word for word, as in every firm service.
-- Expand only: new tables, columns and triggers that let everything pass until a deletion is recorded.
create table firm_erasure_request (
    id           uuid primary key,
    firm_id      uuid        not null references firm (id),
    client_id    uuid,
    status       text        not null check (status in ('requested', 'waiting', 'started', 'completed', 'cancelled', 'expired')),
    handover     text        not null check (handover in ('received', 'declined')),
    requested_by uuid        not null,
    requested_at timestamptz not null,
    confirmed_by uuid,
    confirmed_at timestamptz,
    not_before   timestamptz,
    round        integer     not null default 0,
    asked_at     timestamptz,
    started_at   timestamptz,
    announced_at timestamptz,
    completed_at timestamptz,
    cancelled_by uuid,
    ended_at     timestamptz,
    check ((status in ('requested', 'cancelled', 'expired')) or (confirmed_at is not null and not_before is not null))
);
-- at most one open request per firm and per client group
create unique index firm_erasure_request_open
    on firm_erasure_request (firm_id, coalesce(client_id, '00000000-0000-0000-0000-000000000000'::uuid))
    where status in ('requested', 'waiting', 'started');
create index firm_erasure_request_status on firm_erasure_request (status, requested_at);

create table firm_erasure_service (
    request_id   uuid not null references firm_erasure_request (id) on delete cascade,
    service      text not null,
    round        integer,
    reasons      text[] not null default '{}',
    answered_at  timestamptz,
    deleted      jsonb,
    kept         jsonb,
    confirmed_at timestamptz,
    primary key (request_id, service)
);

alter table firm add column deleted_at timestamptz;
alter table portal_contact add column client_id uuid;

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

create function refuse_erased_scope() returns trigger language plpgsql as $$
declare
    client uuid;
begin
    if coalesce(current_setting('app.erasure', true), '') = 'on' then
        return new;
    end if;
    if tg_nargs > 0 then
        execute format('select ($1).%I::text::uuid', tg_argv[0]) using new into client;
    end if;
    perform pg_advisory_xact_lock_shared(hashtextextended('erasure:' || new.firm_id::text, 0));
    if exists (select 1 from scope_erasure e where e.firm_id = new.firm_id and (e.client_id is null or e.client_id = client)) then
        raise exception 'the firm or client group was deleted' using errcode = 'TFERA';
    end if;
    return new;
end $$;

create function guard_erased_scope(guarded text, client_column text default null) returns void language plpgsql as $$
begin
    execute format('create trigger %I before insert or update on %I for each row execute function refuse_erased_scope(%s)',
        'refuse_erased_scope', guarded, coalesce(quote_literal(client_column), ''));
end $$;

-- the firm's rows here. Not delegation_grant: a grant is the client's own record, ended when the deletion starts.
select guard_erased_scope('membership');
select guard_erased_scope('firm_invitation');
select guard_erased_scope('absence');
select guard_erased_scope('contact_invitation');
select guard_erased_scope('portal_contact', 'client_id');
select guard_erased_scope('signup_origin');
