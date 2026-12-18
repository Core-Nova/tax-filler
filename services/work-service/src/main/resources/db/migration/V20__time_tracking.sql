-- AF24 (flag firm.time_tracking): timers, the firm's rounding rule, billable and cost rates, and the value of each time
-- entry at the rates of the day it was logged. Ids, minutes and amounts only (no names, no notes). Forced row-level
-- security on firm_id like every firm table.

-- One running timer per member: the primary key is the rule. `segment_started_at` is null while the timer is paused;
-- `accumulated_seconds` is what ran before the current segment. The server holds the state, so a timer survives a restart
-- of the app (or of the device).
create table running_timer (
    firm_id             uuid not null,
    member_sub          text not null,
    job_id              uuid,
    task_id             uuid,
    client_id           uuid,
    billable            boolean not null,
    started_at          timestamptz not null,
    segment_started_at  timestamptz,
    accumulated_seconds bigint not null default 0 check (accumulated_seconds >= 0),
    updated_at          timestamptz not null,
    primary key (firm_id, member_sub)
);

-- The firm's rounding of a timer's time (minutes, up or to the nearest step); one row per firm, none: no rounding.
create table time_setting (
    firm_id          uuid primary key,
    rounding_minutes smallint not null check (rounding_minutes in (1, 5, 6, 10, 15, 30, 60)),
    rounding_mode    text not null check (rounding_mode in ('up', 'nearest')),
    updated_at       timestamptz not null,
    updated_by       text not null
);

-- Rates per member (billable rate and internal cost rate) and per service (billable rate; `billable` is the default of an
-- entry on a job of the service). The cost rate is only ever a member's and is only ever read with firm.manage.
create table rate_card (
    firm_id       uuid not null,
    kind          text not null check (kind in ('member', 'service')),
    subject       text not null,
    billable_rate numeric(12, 2) check (billable_rate >= 0),
    cost_rate     numeric(12, 2) check (cost_rate >= 0),
    billable      boolean,
    updated_at    timestamptz not null,
    updated_by    text not null,
    primary key (firm_id, kind, subject),
    check ((kind = 'member' and billable is null) or (kind = 'service' and cost_rate is null))
);

-- What a time entry is worth at the rates of the day it was logged or last repriced; the entry itself carries no rate (the
-- cost rate must not travel with a record every member reads). Removed with the entry.
create table time_value (
    firm_id       uuid not null,
    entry_id      uuid not null,
    member_sub    text not null,
    client_id     uuid,
    job_id        uuid,
    work_date     date not null,
    minutes       integer not null check (minutes >= 0),
    billable      boolean not null,
    billable_rate numeric(12, 2),
    cost_rate     numeric(12, 2),
    currency      char(3) not null,
    updated_at    timestamptz not null,
    primary key (firm_id, entry_id)
);
create index time_value_date on time_value (firm_id, work_date);

alter table running_timer enable row level security;
alter table running_timer force row level security;
create policy running_timer_firm on running_timer
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table time_setting enable row level security;
alter table time_setting force row level security;
create policy time_setting_firm on time_setting
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table rate_card enable row level security;
alter table rate_card force row level security;
create policy rate_card_firm on rate_card
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table time_value enable row level security;
alter table time_value force row level security;
create policy time_value_firm on time_value
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
