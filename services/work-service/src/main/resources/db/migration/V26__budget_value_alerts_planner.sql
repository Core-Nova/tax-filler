-- AF36 (rest, flags firm.reports and firm.time_tracking): money budgets and the planner. Ids, percentages, dates only.
-- Expand only: new tables, nothing the previous release reads is changed.

-- A job's budget alert sent at a percentage of its money budget (priced time against `budgetAmount`): one row per job
-- and percentage, like budget_alert for hours, so a threshold alerts once however many entries follow.
create table budget_value_alert (
    firm_id  uuid not null,
    job_id   uuid not null,
    percent  smallint not null check (percent between 1 and 500),
    sent_at  timestamptz not null,
    primary key (firm_id, job_id, percent)
);

alter table budget_value_alert enable row level security;
alter table budget_value_alert force row level security;
create policy budget_value_alert_firm on budget_value_alert
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
