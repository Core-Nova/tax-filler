-- billing-service (AF41c, flag billing.statement_matching): matches between the firm's own bank statement lines and its
-- open invoices. Only new tables (expand only). Every table has firm_id and forced row-level security on it, as in V1.
-- No reference, counterparty name or account of a statement line is kept: only its place, amount, currency and date.

-- Which client group holds the firm's own bank statements in document-service; none: nothing is matched.
create table statement_matching_settings (
    firm_id       uuid primary key,
    own_client_id uuid,
    updated_by    text not null,
    updated_at    timestamptz not null
);

-- Events already taken by this service's consumers (the inbox): a redelivery changes nothing.
create table consumed_event (
    firm_id     uuid not null,
    event_id    uuid not null,
    subject     text not null,
    consumed_at timestamptz not null,
    primary key (firm_id, event_id)
);

-- A statement of the firm's own account imported in document-service (document.statement_imported); pending until a
-- partner asks for proposals.
create table statement_import (
    firm_id           uuid not null,
    document_id       uuid not null,
    client_id         uuid not null,
    format            text not null check (format in ('camt.053','mt940')),
    transaction_count integer not null check (transaction_count >= 0),
    status            text not null check (status in ('pending','proposed')),
    received_at       timestamptz not null,
    proposed_at       timestamptz,
    proposed_by       text,
    primary key (firm_id, document_id)
);
create index statement_import_recent on statement_import (firm_id, received_at desc);

-- One proposal per credit line with evidence: one invoice (proposed) or several candidates (ambiguous, none picked).
-- client_ids are the candidates' client groups, so lists leave out restricted clients.
create table statement_match (
    id          uuid primary key,
    firm_id     uuid not null,
    document_id uuid not null,
    statement_no integer not null check (statement_no >= 1),
    entry_no    integer not null check (entry_no >= 1),
    amount      numeric(14, 2) not null check (amount > 0),
    currency    text not null check (currency in ('BGN','EUR')),
    booked_on   date not null,
    status      text not null check (status in ('proposed','ambiguous','confirmed','rejected')),
    basis       text check (basis is null or basis in ('number','client_name')),
    invoice_id  uuid,
    candidates  uuid[] not null,
    client_ids  uuid[] not null,
    decided_by  text,
    decided_at  timestamptz,
    created_at  timestamptz not null,
    unique (firm_id, document_id, statement_no, entry_no)
);

alter table statement_matching_settings enable row level security;
alter table statement_matching_settings force row level security;
create policy statement_matching_settings_firm on statement_matching_settings
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table consumed_event enable row level security;
alter table consumed_event force row level security;
create policy consumed_event_firm on consumed_event
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table statement_import enable row level security;
alter table statement_import force row level security;
create policy statement_import_firm on statement_import
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table statement_match enable row level security;
alter table statement_match force row level security;
create policy statement_match_firm on statement_match
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
