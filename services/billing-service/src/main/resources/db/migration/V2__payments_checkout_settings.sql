-- billing-service (AX10, slice B): payments, the portal's checkouts with the payment provider and the provider events
-- taken, and the firm's billing settings. Firm-owned tables have firm_id and forced row-level security on it, as in V1.
-- Two select-only policies open exactly what runs with no firm bound: the provider webhook finds the checkout it names
-- (app.checkout_id), and the overdue sweep finds unpaid invoices past their due date and the firms' settings
-- (app.overdue_sweep). Neither can write; each then binds the record's firm as usual.

-- A payment of an issued invoice: recorded by a member (source manual) or reported by the provider (source provider).
-- Amounts are decimal in the invoice's currency. `reference` is a bank or provider reference, never card data.
create table payment (
    id          uuid primary key,
    firm_id     uuid not null,
    client_id   uuid not null,
    invoice_id  uuid not null,
    amount      numeric(14, 2) not null check (amount > 0),
    currency    text not null check (currency in ('BGN','EUR')),
    paid_on     date not null,
    method      text not null check (method in ('bank_transfer','cash','card','other')),
    source      text not null check (source in ('manual','provider')),
    reference   text check (reference is null or length(reference) <= 100),
    recorded_by text not null,
    created_at  timestamptz not null
);
create index payment_firm on payment (firm_id, created_at desc, id desc);
create index payment_invoice on payment (firm_id, invoice_id);

-- A checkout opened with the payment provider for what was open on an invoice; the provider's webhook names it.
create table checkout_session (
    id           uuid primary key,
    firm_id      uuid not null,
    invoice_id   uuid not null,
    client_id    uuid not null,
    provider     text not null,
    provider_ref text not null,
    amount       numeric(14, 2) not null check (amount > 0),
    currency     text not null check (currency in ('BGN','EUR')),
    checkout_url text not null,
    status       text not null check (status in ('open','paid')),
    opened_by    text not null,
    created_at   timestamptz not null
);
create index checkout_session_invoice on checkout_session (firm_id, invoice_id, created_at desc);

-- Provider events already taken: a redelivery of the same event changes nothing.
create table provider_event (
    firm_id     uuid not null,
    provider    text not null,
    event_id    text not null,
    received_at timestamptz not null,
    primary key (firm_id, provider, event_id)
);

-- The firm's billing settings; a firm without a row has the defaults (the service's configuration).
create table billing_settings (
    firm_id              uuid primary key,
    payment_term_days    integer not null check (payment_term_days between 0 and 120),
    pause_on_overdue     boolean not null,
    overdue_days         integer not null check (overdue_days between 0 and 365),
    first_invoice_number bigint not null check (first_invoice_number between 1 and 9999999999),
    updated_by           text not null,
    updated_at           timestamptz not null
);

alter table payment enable row level security;
alter table payment force row level security;
create policy payment_firm on payment
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table checkout_session enable row level security;
alter table checkout_session force row level security;
create policy checkout_session_firm on checkout_session
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table provider_event enable row level security;
alter table provider_event force row level security;
create policy provider_event_firm on provider_event
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table billing_settings enable row level security;
alter table billing_settings force row level security;
create policy billing_settings_firm on billing_settings
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- The webhook (no firm bound) sees the one checkout whose id it set for this transaction, read-only.
create policy checkout_session_webhook on checkout_session for select
    using (id::text = current_setting('app.checkout_id', true));

-- The overdue sweep (no firm bound, app.overdue_sweep = 'on' for this transaction) sees unpaid issued invoices that
-- have a due date and every firm's settings, read-only.
create policy invoice_overdue_sweep on invoice for select
    using (status in ('issued','partial') and (data ? 'dueDate') and current_setting('app.overdue_sweep', true) = 'on');
create policy billing_settings_overdue_sweep on billing_settings for select
    using (current_setting('app.overdue_sweep', true) = 'on');
