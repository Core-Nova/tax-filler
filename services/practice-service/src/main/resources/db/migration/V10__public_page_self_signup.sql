-- practice-service (AF56, AF59, AF62; flags portal.public_page, portal.self_signup, portal.journey): a firm's public
-- page, the people who signed up on it, their optional consent to the firm's news, the firm roles of its members (who
-- hears of a sign-up when nobody is named) and a client's acceptance of a power of attorney in the portal. Same forced
-- row-level security on firm_id as V1. Firm texts and ids only, except contact_consent and poa_acceptance, which belong
-- to the contact's record (the typed name is the signature and never leaves the service).

create table firm_public_page (
    firm_id           uuid primary key,
    enabled           boolean not null default false,
    slug              text unique check (slug is null or slug ~ '^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$'),
    intro             jsonb not null default '{}'::jsonb,
    how_it_works      jsonb not null default '{}'::jsonb,
    service_ids       uuid[] not null default '{}',
    lead_owner_id     uuid,
    notify_member_ids uuid[] not null default '{}',
    poa_with_proposal boolean not null default false,
    version           integer not null default 1,
    updated_at        timestamptz not null,
    updated_by        text not null,
    check (not enabled or slug is not null)
);

-- One row per sign-up identity announced: the consumer's idempotency. `refused` when the firm's page was off, the
-- sign-up was gone or named another firm; `joined` once the prospect and its portal access exist.
create table self_signup (
    id               uuid primary key,
    firm_id          uuid not null,
    signup_id        uuid not null unique,
    account_id       uuid,
    client_id        uuid,
    lead_id          uuid,
    contact_id       uuid,
    portal_access_id uuid,
    status           text not null check (status in ('pending', 'joined', 'refused')),
    created_at       timestamptz not null
);

-- The firm's news (practice-service holds it per firm and contact): given or withdrawn, with the version of the text.
create table contact_consent (
    id           uuid primary key,
    firm_id      uuid not null,
    contact_id   uuid not null,
    purpose      text not null check (purpose in ('firm_news')),
    decision     text not null check (decision in ('given', 'withdrawn')),
    text_version text not null check (length(text_version) between 1 and 40),
    decided_at   timestamptz not null
);
create index contact_consent_contact on contact_consent (firm_id, contact_id, purpose, decided_at);

-- The firm roles of a member as identity announced them when they joined (identity.member.joined.v1): who holds
-- firm.manage when a sign-up names nobody to tell. member_status still says whether they are active.
create table member_role (
    firm_id    uuid not null,
    member_sub text not null,
    roles      text[] not null,
    primary key (firm_id, member_sub)
);

-- A power of attorney accepted in the portal (AF59): what the contact typed and confirmed and the text it applied to.
-- The legal form an NRA power of attorney needs is [verify]; the firm registers it with the NRA as before.
create table poa_acceptance (
    firm_id      uuid not null,
    poa_id       uuid primary key references poa (id) on delete cascade,
    signer_id    text not null,
    signer_name  text not null check (length(signer_name) between 2 and 120),
    consent      boolean not null check (consent),
    content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
    ip_hash      text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),
    accepted_at  timestamptz not null
);

alter table firm_public_page enable row level security;
alter table firm_public_page force row level security;
create policy firm_public_page_firm on firm_public_page
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
-- The tokenless read names a slug, not a firm: with app.public_slug set for that transaction it may find the one
-- enabled page of that slug (select only), then binds the firm as usual.
create policy firm_public_page_slug on firm_public_page for select
    using (enabled and slug = nullif(current_setting('app.public_slug', true), ''));

alter table self_signup enable row level security;
alter table self_signup force row level security;
create policy self_signup_firm on self_signup
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table contact_consent enable row level security;
alter table contact_consent force row level security;
create policy contact_consent_firm on contact_consent
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table member_role enable row level security;
alter table member_role force row level security;
create policy member_role_firm on member_role
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table poa_acceptance enable row level security;
alter table poa_acceptance force row level security;
create policy poa_acceptance_firm on poa_acceptance
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
