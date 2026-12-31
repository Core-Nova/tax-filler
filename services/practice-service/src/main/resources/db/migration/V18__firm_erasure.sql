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
select guard_erased_scope('client_group', 'client_id');
select guard_erased_scope('entity', 'client_id');
select guard_erased_scope('contact', 'client_id');
select guard_erased_scope('fact', 'client_id');
select guard_erased_scope('assignment', 'client_id');
select guard_erased_scope('service', 'client_id');
select guard_erased_scope('engagement', 'client_id');
select guard_erased_scope('proposal', 'client_id');
select guard_erased_scope('signature_request');
select guard_erased_scope('signature_event');
select guard_erased_scope('poa', 'client_id');
select guard_erased_scope('kep', 'client_id');
select guard_erased_scope('intake_form', 'client_id');
select guard_erased_scope('client_portal_access', 'client_id');
select guard_erased_scope('portal_access', 'client_id');
select guard_erased_scope('client_aml_gate', 'client_id');
select guard_erased_scope('lead', 'client_id');
select guard_erased_scope('related_person', 'client_id');
select guard_erased_scope('authority_alert');
select guard_erased_scope('proposal_acceptance');
select guard_erased_scope('proposal_reminder');
select guard_erased_scope('proposal_renewal');
select guard_erased_scope('firm_branding');
select guard_erased_scope('proposal_fee_letter', 'client_id');
select guard_erased_scope('firm_public_page');
select guard_erased_scope('self_signup', 'client_id');
select guard_erased_scope('contact_consent');
select guard_erased_scope('member_role');
select guard_erased_scope('poa_acceptance');
select guard_erased_scope('member_event_at');
select guard_erased_scope('projection_time');
select guard_erased_scope('firm_legal_details');
select guard_erased_scope('poa_approval');
select guard_erased_scope('consumer_information');
select guard_erased_scope('consumer_contract', 'client_id');
select guard_erased_scope('held_start', 'client_id');

-- The address of a deleted firm's public page is never given out again: people still have the link, and it must not lead to
-- another firm. Only a hash of it is kept, without the firm.
create table retired_page_address (
    slug_hash  text primary key,
    retired_at timestamptz not null
);

create function retire_page_address() returns trigger language plpgsql as $$
begin
    if old.slug is not null and coalesce(current_setting('app.erasure', true), '') = 'on' then
        insert into retired_page_address (slug_hash, retired_at)
        values (encode(sha256(convert_to(old.slug, 'UTF8')), 'hex'), now()) on conflict do nothing;
    end if;
    return old;
end $$;
create trigger retire_page_address before delete on firm_public_page
    for each row execute function retire_page_address();

-- Answers like a taken address (unique_violation), so the settings page says that it is taken.
create function refuse_retired_page_address() returns trigger language plpgsql as $$
begin
    if new.slug is not null and exists (select 1 from retired_page_address
                                         where slug_hash = encode(sha256(convert_to(new.slug, 'UTF8')), 'hex')) then
        raise exception 'the page address was used by a deleted firm' using errcode = 'unique_violation';
    end if;
    return new;
end $$;
create trigger refuse_retired_page_address before insert or update of slug on firm_public_page
    for each row execute function refuse_retired_page_address();
