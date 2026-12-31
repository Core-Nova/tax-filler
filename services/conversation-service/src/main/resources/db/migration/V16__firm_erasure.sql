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
select guard_erased_scope('mailbox', 'client_id');
select guard_erased_scope('triage_item', 'client_id');
select guard_erased_scope('thread', 'client_id');
select guard_erased_scope('message', 'client_id');
select guard_erased_scope('sealed_content');
select guard_erased_scope('mailbox_token');
select guard_erased_scope('inbound_message');
select guard_erased_scope('comment', 'client_id');
select guard_erased_scope('mail', 'client_id');
select guard_erased_scope('template', 'client_id');
select guard_erased_scope('member_directory');
select guard_erased_scope('member_absence');
select guard_erased_scope('feedback', 'client_id');
select guard_erased_scope('feedback_prompt_day');
select guard_erased_scope('client_lead', 'client_id');
select guard_erased_scope('absence_notice');
select guard_erased_scope('inbox_settings');
select guard_erased_scope('firm_mail_settings');
select guard_erased_scope('reply_token');
select guard_erased_scope('mail_header');
select guard_erased_scope('thread_member_read');
select guard_erased_scope('outbound_message');
select guard_erased_scope('delivery_event');
select guard_erased_scope('mail_send_claim');
select guard_erased_scope('projection_time');

-- The address name of a deleted firm is never given out again: its clients may still write to it, and their mail must not
-- reach another firm. Only a hash of the name is kept, without the firm.
create table retired_mail_address (
    local_part_hash text primary key,
    retired_at      timestamptz not null
);

create function retire_mail_address() returns trigger language plpgsql as $$
begin
    if coalesce(current_setting('app.erasure', true), '') = 'on' then
        insert into retired_mail_address (local_part_hash, retired_at)
        values (encode(sha256(convert_to(lower(old.local_part), 'UTF8')), 'hex'), now()) on conflict do nothing;
    end if;
    return old;
end $$;
create trigger retire_mail_address before delete on firm_mail_settings
    for each row execute function retire_mail_address();

-- Answers like a taken name (unique_violation), so the settings page says that the name is taken.
create function refuse_retired_mail_address() returns trigger language plpgsql as $$
begin
    if exists (select 1 from retired_mail_address
                where local_part_hash = encode(sha256(convert_to(lower(new.local_part), 'UTF8')), 'hex')) then
        raise exception 'the address name was used by a deleted firm' using errcode = 'unique_violation';
    end if;
    return new;
end $$;
create trigger refuse_retired_mail_address before insert or update of local_part on firm_mail_settings
    for each row execute function refuse_retired_mail_address();
