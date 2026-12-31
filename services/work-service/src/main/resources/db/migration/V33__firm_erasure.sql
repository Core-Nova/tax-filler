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
select guard_erased_scope('job', 'client_id');
select guard_erased_scope('task', 'client_id');
select guard_erased_scope('job_checklist');
select guard_erased_scope('consumed_event');
select guard_erased_scope('doc_request', 'client_id');
select guard_erased_scope('meeting', 'client_id');
select guard_erased_scope('slot', 'client_id');
select guard_erased_scope('nra_letter', 'client_id');
select guard_erased_scope('approval', 'client_id');
select guard_erased_scope('deadline', 'client_id');
select guard_erased_scope('time_entry', 'client_id');
select guard_erased_scope('timesheet', 'client_id');
select guard_erased_scope('automation', 'client_id');
select guard_erased_scope('automation_run');
select guard_erased_scope('member_directory');
select guard_erased_scope('member_absence');
select guard_erased_scope('billing_hold', 'client_id');
select guard_erased_scope('firm_template');
select guard_erased_scope('firm_template_version');
select guard_erased_scope('template_use');
select guard_erased_scope('capacity_setting');
select guard_erased_scope('budget_alert');
select guard_erased_scope('calendar_meeting', 'client_id');
select guard_erased_scope('calendar_attendee');
select guard_erased_scope('calendar_reminder_sent');
select guard_erased_scope('calendar_rsvp_use');
select guard_erased_scope('running_timer', 'client_id');
select guard_erased_scope('time_setting');
select guard_erased_scope('rate_card');
select guard_erased_scope('time_value', 'client_id');
select guard_erased_scope('booking_setting');
select guard_erased_scope('booking_hours');
select guard_erased_scope('client_team', 'client_id');
select guard_erased_scope('booking', 'client_id');
select guard_erased_scope('job_template', 'client_id');
select guard_erased_scope('recurring_job');
select guard_erased_scope('budget_value_alert');
select guard_erased_scope('client_case', 'client_id');
select guard_erased_scope('return_sync');
select guard_erased_scope('client_status', 'client_id');
select guard_erased_scope('client_engagement', 'client_id');
select guard_erased_scope('registration', 'client_id');
select guard_erased_scope('deadline_alert', 'client_id');
select guard_erased_scope('deadline_not_applicable');
select guard_erased_scope('projection_time');
