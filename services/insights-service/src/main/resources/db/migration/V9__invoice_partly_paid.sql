-- AX12: billing.firm_invoice.partly_paid.v1 gives an invoice the state `partial` (a part payment, still open). No amount is stored.
alter table invoice_fact drop constraint invoice_fact_status_check;
alter table invoice_fact
    add constraint invoice_fact_status_check check (status in ('issued', 'partial', 'paid', 'overdue', 'credited'));
