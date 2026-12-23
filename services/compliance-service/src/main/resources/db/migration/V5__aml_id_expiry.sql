-- AF33: the expiry alerts of identity documents in AML files (flag firm.aml_id_expiry). A document reference of kind
-- id_card may carry `expiresOn`; the daily sweep warns the file's preparer and reviewer 30 days and 7 days before it and
-- on the day (or later, once). One row per file, document and threshold, so a repeat pass sends nothing twice.
create table aml_id_alert (
    firm_id     uuid not null,
    aml_file_id uuid not null,
    document_id uuid not null,
    threshold   text not null check (threshold in ('30', '7', 'expired')),
    sent_at     timestamptz not null,
    primary key (firm_id, aml_file_id, document_id, threshold)
);

alter table aml_id_alert enable row level security;
alter table aml_id_alert force row level security;
create policy aml_id_alert_firm on aml_id_alert
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- The sweep carries no firm: it names itself (app.id_expiry_sweep, transaction-local) and may read, never write, the
-- files under review or approved that hold an identity document with an expiry date, and the alerts already sent;
-- then it binds each file's firm as usual.
create policy aml_file_id_expiry_sweep on aml_file for select
    using (status in ('submitted', 'approved', 'rereview')
        and jsonb_path_exists(data, '$.documents[*] ? (@.kind == "id_card" && exists(@.expiresOn))')
        and current_setting('app.id_expiry_sweep', true) = 'on');
create policy aml_id_alert_id_expiry_sweep on aml_id_alert for select
    using (current_setting('app.id_expiry_sweep', true) = 'on');
