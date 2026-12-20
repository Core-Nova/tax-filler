-- billing-service (V14, flag billing.withdrawal): a person's paid plan and the consumer's right of withdrawal
-- (ЗЗП чл. 50, 52а, 55, 57 [verify]). Only a new table (expand only). The table belongs to the account (holder_id = the
-- token `sub`), with forced row-level security on holder_id through the same setting the firm tables use (app.firm_id,
-- bound by FirmScope: the account id), as the slot tables do with a workspace id.
--
-- The legal record kept per purchase: the express request that the service start within the withdrawal period and the
-- acknowledgement of what that means for the right of withdrawal, each with the version of its text and the time the
-- service received it; the withdrawal statement with its text version and time, and the refund it gives. Never a
-- name, an address, a card or an account number. Who acted (token act.sub, else sub) is kept for the audit trail.

create table plan_purchase (
    id                           uuid primary key,
    holder_id                    uuid not null,
    idempotency_key              uuid not null,
    plan_key                     text not null check (plan_key ~ '^[a-z0-9][a-z0-9_-]{0,59}$'),
    price                        numeric(14, 2) not null check (price >= 0),
    -- the term the price covers, as offered when bought: a refund after an early start is counted over it
    term_days                    integer not null check (term_days between 1 and 3660),
    currency                     text not null check (currency in ('BGN','EUR')),
    status                       text not null check (status in ('active','withdrawn')),
    concluded_at                 timestamptz not null,
    withdrawal_ends_at           timestamptz not null,
    service_starts_at            timestamptz not null,
    early_start_request_version  text check (early_start_request_version is null or length(early_start_request_version) <= 32),
    early_start_requested_at     timestamptz,
    acknowledgement_version      text check (acknowledgement_version is null or length(acknowledgement_version) <= 32),
    acknowledged_at              timestamptz,
    purchased_by                 text not null,
    withdrawal_statement_version text check (withdrawal_statement_version is null or length(withdrawal_statement_version) <= 32),
    withdrawn_at                 timestamptz,
    withdrawn_by                 text,
    refund_amount                numeric(14, 2) check (refund_amount is null or refund_amount >= 0),
    unique (holder_id, idempotency_key),
    -- the request and the acknowledgement are given together or not at all
    constraint plan_purchase_early_start_whole check (
        (early_start_request_version is null) = (early_start_requested_at is null)
        and (acknowledgement_version is null) = (acknowledged_at is null)
        and (early_start_requested_at is null) = (acknowledged_at is null)
    ),
    -- a withdrawn purchase has its statement, time, actor and refund; an active one none of them
    constraint plan_purchase_withdrawal_whole check (
        (status = 'withdrawn') = (withdrawn_at is not null)
        and (withdrawn_at is null) = (withdrawal_statement_version is null)
        and (withdrawn_at is null) = (withdrawn_by is null)
        and (withdrawn_at is null) = (refund_amount is null)
    ),
    constraint plan_purchase_refund_at_most_price check (refund_amount is null or refund_amount <= price)
);
create index plan_purchase_holder on plan_purchase (holder_id, concluded_at desc);

alter table plan_purchase enable row level security;
alter table plan_purchase force row level security;
create policy plan_purchase_holder on plan_purchase
    using (holder_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (holder_id = nullif(current_setting('app.firm_id', true), '')::uuid);
