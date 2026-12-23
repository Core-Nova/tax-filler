-- billing-service (AX10 leftover, V31): refunds through the payment provider, and paying for a person's plan through
-- the provider's checkout. Expand only: two new tables and new nullable columns every existing row satisfies.
--
-- Never card data, an IBAN, a name or free text: references are the provider's own (letters, digits and . - _), amounts
-- are decimal in the record's currency, and who asked is the member's or person's id (token act.sub, else sub).

-- A refund of (part of) a payment the provider took for a firm invoice (AX10): what goes back, where it stands and the
-- provider's reference. Only money the invoice no longer needs is refunded (the invoice was credited, or more was paid
-- than its total), so the invoice's own `paid` and status never change here. `pending` while the provider is asked
-- (outside the transaction), then `succeeded` or `failed` (with the provider's code, or provider_unavailable).
create table payment_refund (
    id              uuid primary key,
    firm_id         uuid not null,
    client_id       uuid not null,
    invoice_id      uuid not null,
    payment_id      uuid not null,
    idempotency_key uuid not null,
    amount          numeric(14, 2) not null check (amount > 0),
    currency        text not null check (currency in ('BGN','EUR')),
    status          text not null check (status in ('pending','succeeded','failed')),
    provider        text not null,
    provider_ref    text check (provider_ref is null or provider_ref ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$'),
    failure_code    text check (failure_code is null or failure_code ~ '^[a-z][a-z0-9_]{0,39}$'),
    requested_by    text not null,
    created_at      timestamptz not null,
    settled_at      timestamptz,
    unique (firm_id, idempotency_key),
    constraint payment_refund_settled_whole check ((status = 'pending') = (settled_at is null)),
    constraint payment_refund_failure_only_failed check (failure_code is null or status = 'failed')
);
create index payment_refund_invoice on payment_refund (firm_id, invoice_id, created_at desc);
create index payment_refund_payment on payment_refund (firm_id, payment_id);

alter table payment_refund enable row level security;
alter table payment_refund force row level security;
create policy payment_refund_firm on payment_refund
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- V31: paying for a plan. A purchase made while a payment provider takes plan payments
-- (taxfiller.billing.plans.payment-provider) is `due` until the provider's signed notice says it was paid; rows from
-- before, or made with no provider configured, keep nulls (no payment is taken here; a refund is paid back by hand).
alter table plan_purchase
    add column payment_status   text check (payment_status is null or payment_status in ('due','paid')),
    add column payment_provider text check (payment_provider is null or payment_provider ~ '^[a-z][a-z0-9-]{1,30}$'),
    add column payment_ref      text check (payment_ref is null or payment_ref ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$'),
    add column paid_at          timestamptz;

alter table plan_purchase
    -- paid: when, by which provider and under its reference; due: none of them yet
    add constraint plan_purchase_paid_whole check (
        (payment_status is not distinct from 'paid') = (paid_at is not null)
        and (paid_at is null) = (payment_ref is null)
        and (payment_status is null or payment_provider is not null)
    );

-- A checkout opened with the provider for a plan's price (V31). The account's (holder_id, the token sub), with forced
-- row-level security through app.firm_id as plan_purchase. The webhook (no account bound) finds the one checkout it
-- names through the same select-only policy as the firm checkouts (app.checkout_id), then binds the account.
create table plan_checkout (
    id           uuid primary key,
    holder_id    uuid not null,
    purchase_id  uuid not null references plan_purchase (id),
    provider     text not null,
    provider_ref text not null,
    amount       numeric(14, 2) not null check (amount > 0),
    currency     text not null check (currency in ('BGN','EUR')),
    checkout_url text not null,
    status       text not null check (status in ('open','paid','closed')),
    created_at   timestamptz not null
);
create index plan_checkout_purchase on plan_checkout (holder_id, purchase_id, created_at desc);

alter table plan_checkout enable row level security;
alter table plan_checkout force row level security;
create policy plan_checkout_holder on plan_checkout
    using (holder_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (holder_id = nullif(current_setting('app.firm_id', true), '')::uuid);
create policy plan_checkout_webhook on plan_checkout for select
    using (id::text = current_setting('app.checkout_id', true));
