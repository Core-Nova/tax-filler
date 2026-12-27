-- TX30 (flag firm.deadline_reminders): what was already said about a deadline: one row per deadline, date and step (days
-- before the date, -1 once the date passed), so each step alerts once and a deadline that moved is told about again. Ids and
-- dates only. The sweep carries no firm: it names itself (app.deadline_sweep, transaction-local), may read which firms have an
-- open deadline or an alert, then binds each firm as usual. Nothing else is visible that way and nothing can be written.
create table deadline_alert (
    firm_id     uuid not null,
    deadline_id uuid not null,
    due         date not null,
    step        smallint not null check (step between -1 and 365),
    job_id      uuid,
    client_id   uuid,
    sent_at     timestamptz not null,
    primary key (firm_id, deadline_id, due, step)
);

alter table deadline_alert enable row level security;
alter table deadline_alert force row level security;
create policy deadline_alert_firm on deadline_alert
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

create policy deadline_alert_sweep on deadline_alert for select
    using (current_setting('app.deadline_sweep', true) = 'on');
create policy deadline_sweep on deadline for select
    using (current_setting('app.deadline_sweep', true) = 'on');
