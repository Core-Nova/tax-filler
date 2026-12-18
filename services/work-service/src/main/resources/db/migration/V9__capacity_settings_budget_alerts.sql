-- AF36 (flag firm.reports): weekly hours per member and budget alerts. Ids, hours and percentages only. Forced row-level
-- security like V1.

-- The hours a member works in a week (Monday to Friday, a fifth each day): one row per member that differs from the firm's
-- default, and one row with member_sub = '' for the default. No row: the configured default (40 hours).
create table capacity_setting (
    firm_id      uuid not null,
    member_sub   text not null default '',
    weekly_hours numeric(5, 2) not null check (weekly_hours between 0 and 80),
    updated_at   timestamptz not null,
    updated_by   text not null,
    primary key (firm_id, member_sub)
);

-- A job's budget alert already sent at a percentage of its budget hours: one row per job and percentage, so a threshold
-- alerts once however many time entries follow.
create table budget_alert (
    firm_id  uuid not null,
    job_id   uuid not null,
    percent  smallint not null check (percent between 1 and 500),
    sent_at  timestamptz not null,
    primary key (firm_id, job_id, percent)
);

alter table capacity_setting enable row level security;
alter table capacity_setting force row level security;
create policy capacity_setting_firm on capacity_setting
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table budget_alert enable row level security;
alter table budget_alert force row level security;
create policy budget_alert_firm on budget_alert
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
