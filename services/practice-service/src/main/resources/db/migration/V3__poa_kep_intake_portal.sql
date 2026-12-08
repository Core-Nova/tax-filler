-- practice-service (AX06, slice C): powers of attorney, the KEP register, intake forms with their answers (in
-- data.answers) and portal access (an identity account linked to a client group, with rights), plus the portal access
-- projection of libs/records (RecordsSchema.PORTAL_TABLES) the decision function reads for portal contacts. Same
-- record shape and the same forced row-level security on firm_id as V1.

create table poa (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null references client_group (id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('draft','signing','signed','active','renewing','revoked')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'scope', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index poa_client on poa (firm_id, client_id);
create index poa_expires on poa (firm_id, (data ->> 'expiresOn'));

-- A KEP certificate of a member (client_id is its own id: it belongs to no client group) or of a contact (client_id is
-- the contact's client group). One per holder.
create table kep (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('valid','ordered')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'provider', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create unique index kep_holder on kep (firm_id, (data ->> 'holderId'));
create index kep_expires on kep (firm_id, (data ->> 'expiresOn'));

create table intake_form (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null references client_group (id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('draft','sent','submitted')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'templateKey', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index intake_form_client on intake_form (firm_id, client_id, status);

-- The portal access records (type `portal-access`); one per contact.
create table client_portal_access (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null references client_group (id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('invited','active','removed')),
    data       jsonb not null,
    label      text generated always as ('') stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create unique index client_portal_access_contact on client_portal_access (firm_id, (data ->> 'contactId'));
create index client_portal_access_client on client_portal_access (firm_id, client_id);

-- libs/records RecordsSchema.PORTAL_TABLES: the active accesses the decision function reads.
create table portal_access (
    firm_id     uuid not null,
    access_id   uuid not null,
    account_sub text not null,
    client_id   uuid not null,
    rights      text[] not null default '{}',
    entity_ids  text[] not null default '{}',
    primary key (firm_id, access_id)
);
create index portal_access_account on portal_access (firm_id, account_sub, client_id);

alter table poa enable row level security;
alter table poa force row level security;
create policy poa_firm on poa
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table kep enable row level security;
alter table kep force row level security;
create policy kep_firm on kep
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table intake_form enable row level security;
alter table intake_form force row level security;
create policy intake_form_firm on intake_form
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table client_portal_access enable row level security;
alter table client_portal_access force row level security;
create policy client_portal_access_firm on client_portal_access
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table portal_access enable row level security;
alter table portal_access force row level security;
create policy portal_access_firm on portal_access
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
