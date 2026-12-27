-- TX04 slice 2 (flag firm.recurring_schedule): the recurring jobs made by themselves. `client_engagement` is a copy of the
-- engagements practice-service announces (`practice.engagement.created.v1`, `.ended.v1`), so work comes back for one that has no
-- job yet: ids, the service key and dates only. ends_on is set when it ended; only_period when it is for one period
-- (AF59: the tax year of a personal return). The sweep carries no firm: it names itself (app.recurring_sweep,
-- transaction-local), may read which firms have an active template, then binds each firm as usual.
create table client_engagement (
    firm_id       uuid not null,
    engagement_id uuid not null,
    client_id     uuid not null,
    entity_id     uuid not null,
    service_key   text not null,
    starts_on     date,
    ends_on       date,
    only_period   text,
    primary key (firm_id, engagement_id)
);
create index client_engagement_service on client_engagement (firm_id, service_key);

alter table client_engagement enable row level security;
alter table client_engagement force row level security;
create policy client_engagement_firm on client_engagement
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

create policy job_template_sweep on job_template for select
    using (current_setting('app.recurring_sweep', true) = 'on');
