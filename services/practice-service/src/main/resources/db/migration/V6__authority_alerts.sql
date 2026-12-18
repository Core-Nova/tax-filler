-- practice-service (AF33): the expiry alerts of powers of attorney and KEP certificates. One row per record, threshold
-- and expiry date already announced, so the daily sweep never sends the same alert twice and a renewed (later) expiry
-- starts again. Ids and dates only.
create table authority_alert (
    id          uuid primary key,
    firm_id     uuid not null,
    record_type text not null check (record_type in ('poa','kep')),
    record_id   uuid not null,
    threshold   text not null check (threshold in ('30','7','expired')),
    expires_on  date not null,
    sent_at     timestamptz not null,
    unique (firm_id, record_id, threshold, expires_on)
);

alter table authority_alert enable row level security;
alter table authority_alert force row level security;
create policy authority_alert_firm on authority_alert
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- The sweep first finds the firms with something running out (no firm bound, app.authority_sweep = 'on' for that
-- transaction): select only, and only the records that can still expire. It then binds each firm as usual.
create policy poa_authority_sweep on poa for select
    using (status in ('active','renewing') and (data ? 'expiresOn') and current_setting('app.authority_sweep', true) = 'on');
create policy kep_authority_sweep on kep for select
    using (status in ('valid','ordered') and current_setting('app.authority_sweep', true) = 'on');
