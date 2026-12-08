-- practice-service (AX06, slice B): the service catalogue, engagements, proposals with their lines (in data.lines),
-- the signing requests sent to the e-signature provider and the provider callbacks already handled. Same record shape
-- and the same forced row-level security on firm_id as V1.

-- A catalogue service belongs to no client group: client_id is its own id, as for client_group.
create table service (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null check (client_id = id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('live','retired')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'name', '') || ' ' || coalesce(data ->> 'key', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create unique index service_key on service (firm_id, (data ->> 'key'));

-- client_id is the client group of the engagement's entity.
create table engagement (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null references client_group (id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('active','ended')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'serviceKey', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index engagement_client on engagement (firm_id, client_id);
create index engagement_service on engagement (firm_id, (data ->> 'serviceKey'));
create index engagement_proposal on engagement (firm_id, (data ->> 'proposalId'));

create table proposal (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null references client_group (id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('draft','sent','viewed','signed','declined','withdrawn')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'title', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index proposal_client on proposal (firm_id, client_id, status);

-- One row per signing request sent to the provider (a proposal reopened and sent again has several).
create table signature_request (
    id          uuid primary key,
    firm_id     uuid not null,
    proposal_id uuid not null references proposal (id) on delete cascade,
    provider    text not null,
    reference   text not null,
    created_at  timestamptz not null
);
create index signature_request_proposal on signature_request (proposal_id);

-- Provider callbacks already applied: a repeated eventId changes nothing.
create table signature_event (
    firm_id      uuid not null,
    event_id     text not null,
    proposal_id  uuid not null references proposal (id) on delete cascade,
    outcome      text not null check (outcome in ('viewed','signed','declined')),
    document_ref text,
    received_at  timestamptz not null,
    primary key (firm_id, event_id)
);

alter table service enable row level security;
alter table service force row level security;
create policy service_firm on service
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table engagement enable row level security;
alter table engagement force row level security;
create policy engagement_firm on engagement
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table proposal enable row level security;
alter table proposal force row level security;
create policy proposal_firm on proposal
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table signature_request enable row level security;
alter table signature_request force row level security;
create policy signature_request_firm on signature_request
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
-- The provider's callback carries no firm token: after its signature is verified, the service names the one proposal
-- of the callback (app.callback_proposal, transaction-local) and may read that proposal's signing requests to learn
-- the firm, then binds the firm as usual. Nothing else is visible that way, and nothing can be written.
create policy signature_request_callback on signature_request for select
    using (proposal_id = nullif(current_setting('app.callback_proposal', true), '')::uuid);

alter table signature_event enable row level security;
alter table signature_event force row level security;
create policy signature_event_firm on signature_event
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
