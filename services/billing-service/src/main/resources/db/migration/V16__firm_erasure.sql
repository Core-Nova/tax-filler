-- V48 (ADR 0007): the deletion of a whole firm and of one client group. libs/records ErasureSchema.TABLES, word for word:
-- scope_erasure is the work list and the mark that stays (ids, times and counts, no personal data), and the trigger
-- refuses to write a row of a deleted firm or client group, so a late event cannot bring anything back.
-- Expand only: a new table and triggers that let everything pass until a deletion is recorded.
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

-- every firm-owned table; with client_id where a row belongs to a client group
select guard_erased_scope('record_activity');
select guard_erased_scope('idempotency_key');
select guard_erased_scope('client_access', 'client_id');
select guard_erased_scope('member_status');
select guard_erased_scope('portal_access', 'client_id');
select guard_erased_scope('invoice', 'client_id');
select guard_erased_scope('invoice_number_series');
select guard_erased_scope('extra_work', 'client_id');
select guard_erased_scope('payment', 'client_id');
select guard_erased_scope('checkout_session', 'client_id');
select guard_erased_scope('provider_event');
select guard_erased_scope('billing_settings');
select guard_erased_scope('payment_method', 'client_id');
select guard_erased_scope('payment_attempt', 'client_id');
select guard_erased_scope('statement_matching_settings');
select guard_erased_scope('consumed_event');
select guard_erased_scope('statement_import', 'client_id');
select guard_erased_scope('statement_match');
select guard_erased_scope('invoice_reminder');
select guard_erased_scope('payment_refund', 'client_id');
select guard_erased_scope('projection_time');

-- The client slots name a workspace, and a firm's workspace has the firm's id. An own workspace is never marked, so its
-- rows pass.
create function refuse_erased_workspace() returns trigger language plpgsql as $$
begin
    perform pg_advisory_xact_lock_shared(hashtextextended('erasure:' || new.workspace_id::text, 0));
    if exists (select 1 from scope_erasure e where e.firm_id = new.workspace_id and e.client_id is null) then
        raise exception 'the firm was deleted' using errcode = 'TFERA';
    end if;
    return new;
end $$;
create trigger refuse_erased_workspace before insert or update on slot_use
    for each row execute function refuse_erased_workspace();
create trigger refuse_erased_workspace before insert or update on slot_entitlement
    for each row execute function refuse_erased_workspace();
