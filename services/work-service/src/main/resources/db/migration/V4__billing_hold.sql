-- work-service (AX10 slice B): billing-service's "pause on overdue". An overdue invoice whose firm asks for the pause
-- (billing.firm_invoice.overdue.v1 with pauseWork) holds its client group's new work until it is paid or credited
-- (billing.firm_invoice.paid.v1 / .credited.v1). A job created while a hold exists is marked `billingHold`; the mark is
-- cleared when the client's last hold goes. Firm-owned, forced row-level security as every other table.
create table billing_hold (
    firm_id    uuid not null,
    invoice_id uuid not null,
    client_id  uuid not null,
    since      timestamptz not null,
    primary key (firm_id, invoice_id)
);
create index billing_hold_client on billing_hold (firm_id, client_id);

alter table billing_hold enable row level security;
alter table billing_hold force row level security;
create policy billing_hold_firm on billing_hold
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
