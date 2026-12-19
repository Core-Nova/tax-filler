-- practice-service (AF36, flag firm.proposals): the letter that tells a client what a percent fee change did to the
-- lines of a renewal proposal. It is drafted when the firm applies the change, sent (and then read-only) with the
-- proposal. `lines` holds per affected line: service key, entity, period, old fee, new fee and the date the new fee
-- applies from, each fee in the currency of its year. Ids, dates and decimal amounts only; never logged.
-- Same forced row-level security on firm_id as V1.
create table proposal_fee_letter (
    id          uuid primary key,
    firm_id     uuid not null,
    client_id   uuid not null,
    proposal_id uuid not null references proposal (id) on delete cascade,
    status      text not null check (status in ('draft','sent')),
    lines       jsonb not null,
    created_at  timestamptz not null,
    updated_at  timestamptz not null,
    sent_at     timestamptz,
    check ((status = 'sent') = (sent_at is not null))
);

-- One open (draft) letter per proposal: applying the change again rewrites it, never adds a second one.
create unique index proposal_fee_letter_one_draft on proposal_fee_letter (proposal_id) where status = 'draft';
create index proposal_fee_letter_client on proposal_fee_letter (firm_id, client_id, created_at desc);

alter table proposal_fee_letter enable row level security;
alter table proposal_fee_letter force row level security;
create policy proposal_fee_letter_firm on proposal_fee_letter
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
