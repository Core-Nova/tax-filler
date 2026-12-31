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
select guard_erased_scope('client_status', 'client_id');
select guard_erased_scope('accounting_setting');
select guard_erased_scope('accounting_profile', 'client_id');
select guard_erased_scope('vat_period', 'client_id');
select guard_erased_scope('vat_import');
select guard_erased_scope('vat_entry', 'client_id');
select guard_erased_scope('vat_snapshot');
select guard_erased_scope('vat_snapshot_file');
select guard_erased_scope('sealed_content');
select guard_erased_scope('payroll_person', 'client_id');
select guard_erased_scope('payroll_contract', 'client_id');
select guard_erased_scope('payroll_absence', 'client_id');
select guard_erased_scope('payroll_civil_payment', 'client_id');
select guard_erased_scope('payroll_run', 'client_id');
select guard_erased_scope('payroll_run_input');
select guard_erased_scope('payroll_snapshot');
select guard_erased_scope('book_account', 'client_id');
select guard_erased_scope('journal_entry', 'client_id');
select guard_erased_scope('journal_line');
select guard_erased_scope('item_settlement');
select guard_erased_scope('posting_rule_override', 'client_id');
select guard_erased_scope('bank_movement', 'client_id');
select guard_erased_scope('bank_match');
select guard_erased_scope('fixed_asset', 'client_id');
select guard_erased_scope('asset_depreciation');
select guard_erased_scope('book_month', 'client_id');
select guard_erased_scope('book_year', 'client_id');
select guard_erased_scope('book_snapshot');
select guard_erased_scope('corporate_year', 'client_id');
select guard_erased_scope('corporate_result');
select guard_erased_scope('corporate_snapshot');
select guard_erased_scope('projection_time');
