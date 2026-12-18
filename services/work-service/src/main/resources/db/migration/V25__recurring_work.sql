-- AF08, recurring work. `job_template` is a record table in the shape of V3's automation (data is the contract's
-- JobTemplateData: name, service, recurrence, the compliance-calendar rule its due dates come from, checklist and tasks);
-- firm-wide, so client_id stays null. `recurring_job` is the ledger of what generation made: one row per template,
-- engagement and period, so a rerun (or a job deleted by hand) never makes a period twice. Due dates are not stored
-- here: they are the rule pack's, copied onto the job.
create table job_template (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('active', 'paused')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'name', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index job_template_firm on job_template (firm_id, status, (data ->> 'serviceKey'));

create table recurring_job (
    firm_id       uuid not null,
    template_id   uuid not null,
    engagement_id uuid not null,
    period        text not null,
    job_id        uuid not null,
    created_at    timestamptz not null,
    primary key (firm_id, template_id, engagement_id, period)
);

alter table job_template enable row level security;
alter table job_template force row level security;
create policy job_template_firm on job_template
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table recurring_job enable row level security;
alter table recurring_job force row level security;
create policy recurring_job_firm on recurring_job
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
