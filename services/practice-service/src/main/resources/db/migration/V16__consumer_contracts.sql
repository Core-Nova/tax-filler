-- practice-service (V44, flag firm.proposals): a private person who accepts a firm's proposal online is a consumer in a
-- distance contract with the firm (ЗЗП чл. 47, 49, 50, 52а, 55 [verify]).
--
-- consumer_information: the information shown before the order, frozen when the proposal is sent: the text in both
-- languages, its version and hash, and the same facts as data (trader, lines with VAT, statements, form). Never changed;
-- a proposal sent again gets a new row, named by the proposal's data (consumerInformationId).
create table consumer_information (
    id           uuid primary key,
    firm_id      uuid not null,
    proposal_id  uuid not null references proposal (id) on delete cascade,
    version      text not null check (length(version) between 1 and 32),
    text_bg      text not null check (length(text_bg) > 0),
    text_en      text not null check (length(text_en) > 0),
    content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
    facts        jsonb not null,
    created_at   timestamptz not null
);
create index consumer_information_proposal on consumer_information (proposal_id);

-- consumer_contract: one per accepted proposal: what was shown, when it was concluded, until when the person may withdraw,
-- the two early-start statements (both or none), when work may start and did, and the withdrawal with its settlement.
-- The person's name in the statement belongs to the statement and never leaves the service in an event.
create table consumer_contract (
    proposal_id             uuid primary key references proposal (id),
    firm_id                 uuid not null,
    client_id               uuid not null,
    information_id          uuid not null references consumer_information (id),
    concluded_at            timestamptz not null,
    withdrawal_ends_at      timestamptz not null,
    request_version         text check (request_version is null or length(request_version) between 1 and 32),
    acknowledgement_version text check (acknowledgement_version is null or length(acknowledgement_version) between 1 and 32),
    starts_at               timestamptz not null,
    started_at              timestamptz,
    withdrawn_at            timestamptz,
    withdrawn_by            text,
    statement_version       text check (statement_version is null or length(statement_version) between 1 and 32),
    consumer_name           text check (consumer_name is null or length(consumer_name) between 1 and 120),
    settlement              jsonb,
    settled_at              timestamptz,
    settled_by              text,
    constraint consumer_contract_statements_whole check ((request_version is null) = (acknowledgement_version is null)),
    -- without both statements nothing starts before the withdrawal period ends
    constraint consumer_contract_no_early_start check (request_version is not null or starts_at >= withdrawal_ends_at),
    constraint consumer_contract_started_in_time check (started_at is null or started_at >= starts_at),
    constraint consumer_contract_withdrawal_whole check (
        (withdrawn_at is null) = (withdrawn_by is null)
        and (withdrawn_at is null) = (statement_version is null)
        and (withdrawn_at is null) = (consumer_name is null)
        and (withdrawn_at is null) = (settlement is null)
        and (settled_at is null or withdrawn_at is not null)
    )
);
create index consumer_contract_waiting on consumer_contract (starts_at) where started_at is null and withdrawn_at is null;

alter table consumer_information enable row level security;
alter table consumer_information force row level security;
create policy consumer_information_firm on consumer_information
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table consumer_contract enable row level security;
alter table consumer_contract force row level security;
create policy consumer_contract_firm on consumer_contract
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
-- The daily start sweep first finds the firms with a contract whose period has ended (no firm bound, app.consumer_sweep =
-- 'on' for that transaction): select only, and only contracts that wait. It then binds each firm as usual.
create policy consumer_contract_sweep on consumer_contract for select
    using (started_at is null and withdrawn_at is null and current_setting('app.consumer_sweep', true) = 'on');

create trigger consumer_information_unchangeable before update on consumer_information
    for each row execute function evidence_unchangeable();
create trigger consumer_contract_conclusion_unchangeable before update on consumer_contract
    for each row when (
        (old.information_id, old.concluded_at, old.withdrawal_ends_at, old.request_version, old.acknowledgement_version, old.starts_at)
        is distinct from
        (new.information_id, new.concluded_at, new.withdrawal_ends_at, new.request_version, new.acknowledgement_version, new.starts_at)
        or (old.withdrawn_at is not null and (old.withdrawn_at, old.statement_version, old.consumer_name)
            is distinct from (new.withdrawn_at, new.statement_version, new.consumer_name))
    ) execute function evidence_unchangeable();
