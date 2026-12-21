-- billing-service (AX10 leftover): one row per payment reminder sent for an invoice, so a reminder can be limited (an
-- interval between two and a cap in a rolling period; taxfiller.billing.reminders). Expand only: a new table, nothing
-- else changes. `source` says who asked: a member by hand, or the system (no sweep sends reminders yet, the value is
-- there so one would share the same record). No person, address or text is stored: the invoice and the time only.
-- The check and the insert run in the firm transaction that holds the invoice row's lock (select ... for update), so two
-- reminders at once cannot both pass.

create table invoice_reminder (
    id          uuid primary key,
    firm_id     uuid not null,
    invoice_id  uuid not null,
    sent_at     timestamptz not null,
    source      text not null check (source in ('manual','automatic'))
);

create index invoice_reminder_by_invoice on invoice_reminder (firm_id, invoice_id, sent_at desc);

alter table invoice_reminder enable row level security;
alter table invoice_reminder force row level security;
create policy invoice_reminder_firm on invoice_reminder
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
