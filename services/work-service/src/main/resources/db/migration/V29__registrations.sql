-- TX14 (flag firm.registrations): registrations and certificates of a client before the registers and the NRA, a record table
-- in the shape of V2's nra_letter (data is the contract's RegistrationData). The kind's form, documents, term and fee come from
-- libs/service-catalogue and are copied onto the record when it is made. Its dates stand in `deadline` as records with
-- `data.registrationId`.
create table registration (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in
        ('preparing', 'waiting_client', 'signed', 'filed', 'instructions', 'entered', 'refused', 'withdrawn')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'title', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index registration_firm on registration (firm_id, status, created_at desc);
create index deadline_registration on deadline (firm_id, (data ->> 'registrationId')) where data ->> 'registrationId' is not null;

alter table registration enable row level security;
alter table registration force row level security;
create policy registration_firm on registration
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
