-- billing-service (AF40): saved payment methods of a client group (a card or a direct-debit mandate, saved by a portal
-- contact on the payment provider's hosted page), payments of an invoice with a saved method (an off-session charge or
-- a direct-debit collection on the due date) and the firm's pre-notification days. PCI SAQ-A: no card number, IBAN or
-- security code ever reaches this service; a method is the provider's token plus display hints (brand, last four
-- digits, expiry, the mandate reference). Firm-owned tables have firm_id and forced row-level security, as in V1.
-- Select-only policies open what runs with no firm bound: the webhook finds the method or attempt it names
-- (app.payment_method_id, app.payment_attempt_id) and the direct-debit sweep finds the firms with an active mandate or a
-- scheduled collection (app.debit_sweep).

create table payment_method (
    id                uuid primary key,
    firm_id           uuid not null,
    client_id         uuid not null,
    kind              text not null check (kind in ('card','direct_debit')),
    status            text not null check (status in ('pending','active','removed')),
    provider          text not null,
    setup_ref         text not null check (length(setup_ref) <= 100),
    setup_url         text not null,
    provider_token    text check (provider_token is null or length(provider_token) <= 100),
    brand             text check (brand is null or brand in ('visa','mastercard','amex','other')),
    last4             text check (last4 is null or last4 ~ '^[0-9]{4}$'),
    exp_month         integer check (exp_month is null or exp_month between 1 and 12),
    exp_year          integer check (exp_year is null or exp_year between 2000 and 2100),
    mandate_reference text check (mandate_reference is null or length(mandate_reference) <= 35),
    created_by        text not null,
    created_at        timestamptz not null,
    activated_at      timestamptz,
    removed_by        text,
    removed_at        timestamptz,
    check (status <> 'active' or (provider_token is not null and last4 is not null)),
    check (kind <> 'direct_debit' or status <> 'active' or mandate_reference is not null)
);
create index payment_method_client on payment_method (firm_id, client_id, created_at desc);
-- one active method of each kind per client group: a newer one replaces the older
create unique index payment_method_one_active on payment_method (firm_id, client_id, kind) where status = 'active';

-- An invoice paid with a saved method: a charge the contact asks for (kind charge, with their Idempotency-Key) or a
-- direct-debit collection the sweep schedules for the due date (kind collection). The outcome comes from the
-- provider's signed webhook; a failure leaves the invoice unpaid with the reason here and in its history.
create table payment_attempt (
    id              uuid primary key,
    firm_id         uuid not null,
    client_id       uuid not null,
    invoice_id      uuid not null,
    method_id       uuid not null,
    kind            text not null check (kind in ('charge','collection')),
    status          text not null check (status in ('scheduled','pending','succeeded','failed','cancelled')),
    amount          numeric(14, 2) not null check (amount > 0),
    currency        text not null check (currency in ('BGN','EUR')),
    idempotency_key uuid,
    provider        text not null,
    provider_ref    text check (provider_ref is null or length(provider_ref) <= 100),
    collect_on      date,
    notified_on     date,
    failure_reason  text check (failure_reason is null or failure_reason in
        ('card_declined','insufficient_funds','expired_method','mandate_revoked','provider_unavailable','method_removed','other')),
    requested_by    text not null,
    created_at      timestamptz not null,
    updated_at      timestamptz not null,
    check (kind <> 'collection' or collect_on is not null)
);
create unique index payment_attempt_key on payment_attempt (firm_id, idempotency_key) where idempotency_key is not null;
create index payment_attempt_invoice on payment_attempt (firm_id, invoice_id, created_at desc);
create index payment_attempt_due on payment_attempt (firm_id, collect_on) where status = 'scheduled';
-- one open attempt per invoice: a second charge waits for the first one's outcome
create unique index payment_attempt_open on payment_attempt (firm_id, invoice_id) where status in ('scheduled','pending');

alter table payment_method enable row level security;
alter table payment_method force row level security;
create policy payment_method_firm on payment_method
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table payment_attempt enable row level security;
alter table payment_attempt force row level security;
create policy payment_attempt_firm on payment_attempt
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

create policy payment_method_webhook on payment_method for select
    using (id::text = current_setting('app.payment_method_id', true));
create policy payment_attempt_webhook on payment_attempt for select
    using (id::text = current_setting('app.payment_attempt_id', true));

create policy payment_method_debit_sweep on payment_method for select
    using (kind = 'direct_debit' and status = 'active' and current_setting('app.debit_sweep', true) = 'on');
create policy payment_attempt_debit_sweep on payment_attempt for select
    using (status = 'scheduled' and current_setting('app.debit_sweep', true) = 'on');

-- A payment made with a saved method: card (charge) or direct_debit (collection).
alter table payment drop constraint payment_method_check;
alter table payment add constraint payment_method_check check (method in ('bank_transfer','cash','card','direct_debit','other'));

-- [verify] Days between the pre-notification of a direct-debit collection and the collection (SEPA rulebook: 14
-- calendar days unless the creditor and the debtor agreed otherwise).
alter table billing_settings add column debit_notice_days integer not null default 14 check (debit_notice_days between 1 and 30);
