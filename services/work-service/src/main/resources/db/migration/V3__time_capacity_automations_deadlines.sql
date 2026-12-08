-- work-service (AX07, slice C): deadlines, time entries and weekly timesheets, automation rules and their runs, and
-- the members' absences for capacity. Record tables in the shape of V1's (data is the contract's *Data schema;
-- client_id the client group, null for firm-wide rows; label what `q` and `sort=name` use). Forced row-level security
-- on firm_id like every firm table.

create table deadline (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('upcoming','met','missed')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'title', data ->> 'ruleKey', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index deadline_firm on deadline (firm_id, status, (data ->> 'due'));
-- One deadline per entity, rule, year and period (generating twice makes nothing twice; a manual one is 409 duplicate).
create unique index deadline_natural on deadline (
    firm_id, (data ->> 'entityId'), (data ->> 'ruleKey'), (coalesce(data ->> 'year', '')), (coalesce(data ->> 'period', ''))
);

create table time_entry (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('open','submitted','approved')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'note', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index time_entry_member_week on time_entry (firm_id, (data ->> 'memberId'), (data ->> 'week'));
create index time_entry_job on time_entry (firm_id, (data ->> 'jobId'));

create table timesheet (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('open','submitted','approved')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'week', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
-- One timesheet per member and ISO week.
create unique index timesheet_member_week on timesheet (firm_id, (data ->> 'memberId'), (data ->> 'week'));

create table automation (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('on','off')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'name', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index automation_trigger on automation (firm_id, status, (data -> 'trigger' ->> 'event'));

-- Every run of an automation: issued at once, or waiting until due_at (afterDays, repeatEveryDays). facts are the
-- event's ids and codes the conditions read; outcome is issued, skipped (a condition failed) or cancelled (the rule
-- was paused or deleted meanwhile).
create table automation_run (
    id            uuid primary key,
    firm_id       uuid not null,
    automation_id uuid not null,
    event_key     text not null,
    facts         jsonb not null,
    due_at        timestamptz not null,
    fired_at      timestamptz,
    outcome       text check (outcome in ('issued','skipped','cancelled'))
);
create index automation_run_due on automation_run (due_at) where fired_at is null;
create index automation_run_rule on automation_run (firm_id, automation_id, due_at desc);

-- identity's memberships (identity.member.joined.v1): a membership id to the account id the work records use.
create table member_directory (
    firm_id       uuid not null,
    membership_id uuid not null,
    account_sub   text not null,
    primary key (firm_id, membership_id)
);

-- identity's absences (identity.member.absence_set.v1): dates and the covering membership, never a reason.
create table member_absence (
    firm_id             uuid not null,
    absence_id          uuid not null,
    membership_id       uuid not null,
    from_date           date not null,
    to_date             date not null,
    cover_membership_id uuid,
    primary key (firm_id, absence_id)
);
create index member_absence_dates on member_absence (firm_id, from_date, to_date);

alter table deadline enable row level security;
alter table deadline force row level security;
create policy deadline_firm on deadline
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table time_entry enable row level security;
alter table time_entry force row level security;
create policy time_entry_firm on time_entry
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table timesheet enable row level security;
alter table timesheet force row level security;
create policy timesheet_firm on timesheet
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table automation enable row level security;
alter table automation force row level security;
create policy automation_firm on automation
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table automation_run enable row level security;
alter table automation_run force row level security;
create policy automation_run_firm on automation_run
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
-- The sweep that fires waiting runs carries no firm: it names itself (app.automation_sweep, transaction-local) and may
-- read the firm and id of runs still waiting, then binds each run's firm as usual. Nothing else is visible that way,
-- and nothing can be written.
create policy automation_run_sweep on automation_run for select
    using (fired_at is null and current_setting('app.automation_sweep', true) = 'on');

alter table member_directory enable row level security;
alter table member_directory force row level security;
create policy member_directory_firm on member_directory
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table member_absence enable row level security;
alter table member_absence force row level security;
create policy member_absence_firm on member_absence
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
