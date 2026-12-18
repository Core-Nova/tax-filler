-- AF05 (flag firm.absence_cover): who a client's messages wait for, and the away notices already sent.

-- The lead of a client group (practice.client.access_changed.v1 `leadId`): the member whose absence the client sees and
-- whose cover takes the client's new messages. Null when the assignment was deleted.
create table client_lead (
    firm_id   uuid not null,
    client_id uuid not null,
    lead_sub  text,
    primary key (firm_id, client_id)
);

-- One e-mail auto-reply per thread and absence: the row is the claim, made before the mail is handed over.
create table absence_notice (
    firm_id    uuid not null,
    thread_id  uuid not null,
    absence_id uuid not null,
    sent_at    timestamptz not null,
    primary key (firm_id, thread_id, absence_id)
);

alter table client_lead enable row level security;
alter table client_lead force row level security;
create policy client_lead_firm on client_lead
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table absence_notice enable row level security;
alter table absence_notice force row level security;
create policy absence_notice_firm on absence_notice
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
