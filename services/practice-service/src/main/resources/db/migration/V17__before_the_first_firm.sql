-- practice-service (V47): no work before the anti-money-laundering check, the firm's identity and privacy information on
-- its public page, and prospects closed as lost. Expand only.

-- A prospect that will not become a client. Compliance-service starts the retention of its AML file from it.
alter table client_group drop constraint client_group_status_check;
alter table client_group add constraint client_group_status_check
    check (status in ('prospect','client','leaving','former','lost'));

-- When compliance-service last said that the group has no approved AML file any more; the later of this and approved_at counts.
alter table client_aml_gate add column ended_at timestamptz;

-- A signed proposal whose work waits for the group's AML clearance (flag firm.aml_required): no engagement and no
-- practice.proposal.signed.v1 until then. A private person's contract waits in consumer_contract instead. Ids and times only.
create table held_start (
    proposal_id uuid primary key references proposal (id),
    firm_id     uuid not null,
    client_id   uuid not null,
    signed_at   timestamptz not null,
    released_at timestamptz
);
create index held_start_waiting on held_start (firm_id, client_id) where released_at is null;

alter table held_start enable row level security;
alter table held_start force row level security;
create policy held_start_firm on held_start
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
-- The hourly start sweep first finds the firms with waiting work (no firm bound, app.consumer_sweep = 'on'): select only.
create policy held_start_sweep on held_start for select
    using (released_at is null and current_setting('app.consumer_sweep', true) = 'on');

-- The firm's own privacy information for the people who sign up on its page (GDPR Art. 13): a link or a text.
alter table firm_public_page add column privacy_url text
    check (privacy_url is null or (length(privacy_url) <= 500 and privacy_url like 'https://%'));
alter table firm_public_page add column privacy_text jsonb not null default '{}'::jsonb;
