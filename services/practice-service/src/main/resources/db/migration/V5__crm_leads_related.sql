-- practice-service (AF39): the lead pipeline (prospects before they are client groups) and links between people of
-- client groups. Same record shape and forced row-level security on firm_id as V1.

-- A lead belongs to no client group yet (client_id is its own id, like a catalogue service); winning it makes one.
create table lead (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('new','contacted','proposal_sent','won','lost')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'name', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index lead_status on lead (firm_id, status);
create index lead_owner on lead (firm_id, (data ->> 'ownerId'));

create table related_person (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null references client_group (id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('active')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'relation', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index related_person_client on related_person (firm_id, client_id);

alter table lead enable row level security;
alter table lead force row level security;
create policy lead_firm on lead
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table related_person enable row level security;
alter table related_person force row level security;
create policy related_person_firm on related_person
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
