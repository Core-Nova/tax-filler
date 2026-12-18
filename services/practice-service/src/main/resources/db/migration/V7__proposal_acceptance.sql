-- practice-service (AF32, flag firm.proposals): proposals that expire, the online acceptance record, the reminders
-- sent until a proposal is signed and the yearly renewals made. Same forced row-level security on firm_id as V1.
-- Ids, hashes and times only; the signer's typed name is kept here (it is the signature) and never leaves the service.

alter table proposal drop constraint proposal_status_check;
alter table proposal add constraint proposal_status_check
    check (status in ('draft','sent','viewed','signed','declined','withdrawn','expired'));

-- One row per accepted proposal: what the client typed and confirmed, and what it applied to (the content hash).
create table proposal_acceptance (
    firm_id      uuid not null,
    proposal_id  uuid primary key references proposal (id) on delete cascade,
    signer_id    text not null,
    signer_name  text not null check (length(signer_name) between 2 and 120),
    consent      boolean not null check (consent),
    content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
    ip_hash      text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),
    accepted_at  timestamptz not null
);

-- A reminder slot already announced: slot 1 is day 3, slot 2 day 7, then every seventh day. A rerun sends nothing twice.
create table proposal_reminder (
    id          uuid primary key,
    firm_id     uuid not null,
    proposal_id uuid not null references proposal (id) on delete cascade,
    slot        integer not null check (slot >= 1),
    sent_at     timestamptz not null,
    unique (proposal_id, slot)
);

-- An engagement already renewed for the term ending on `term_end`: the sweep makes one draft per engagement and term.
create table proposal_renewal (
    id            uuid primary key,
    firm_id       uuid not null,
    engagement_id uuid not null references engagement (id) on delete cascade,
    term_end      date not null,
    proposal_id   uuid not null references proposal (id) on delete cascade,
    created_at    timestamptz not null,
    unique (engagement_id, term_end)
);

alter table proposal_acceptance enable row level security;
alter table proposal_acceptance force row level security;
create policy proposal_acceptance_firm on proposal_acceptance
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table proposal_reminder enable row level security;
alter table proposal_reminder force row level security;
create policy proposal_reminder_firm on proposal_reminder
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table proposal_renewal enable row level security;
alter table proposal_renewal force row level security;
create policy proposal_renewal_firm on proposal_renewal
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- The daily sweep first finds the firms with something to do (no firm bound, app.proposal_sweep = 'on' for that
-- transaction): select only, and only proposals out for signature and active engagements with a term end. It then binds
-- each firm as usual.
create policy proposal_proposal_sweep on proposal for select
    using (status in ('sent','viewed') and current_setting('app.proposal_sweep', true) = 'on');
create policy engagement_proposal_sweep on engagement for select
    using (status = 'active' and (data ? 'to') and current_setting('app.proposal_sweep', true) = 'on');
