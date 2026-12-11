-- insights-service (AX12, slice B): what reports, the planner and search need. Still ids, codes, states, dates, hours
-- and (issued invoices) amounts per currency; the one exception is search_doc's label, the name a source shows unsealed.
-- Every new table has firm_id and forced row-level security, like V1.

-- Jobs: the budget in hours (work.job.planned.v1) and the day the job was filed (work.job.status_changed.v1 to filed).
alter table job_fact add column budget_hours numeric(9, 2);
alter table job_fact add column filed_on date;

-- Invoices: the issued event's total, currency and due date (billing, AX12), the day issued and the day paid.
alter table invoice_fact add column total numeric(14, 2);
alter table invoice_fact add column currency text check (currency is null or currency in ('BGN', 'EUR'));
alter table invoice_fact add column due_date date;
alter table invoice_fact add column issued_on date;
alter table invoice_fact add column paid_on date;

-- Triage items assigned to a member (conversation.triage.item_created / item_changed).
alter table today_item drop constraint today_item_kind_check;
alter table today_item add constraint today_item_kind_check check (kind in ('approval', 'aml', 'poa', 'kep', 'triage'));

-- One time entry of work-service (work.time_entry.changed.v1): whose, which day, minutes, billable, job and client.
create table time_entry_fact (
    firm_id    uuid not null,
    entry_id   uuid not null,
    member_id  text not null,
    day        date not null,
    minutes    integer not null check (minutes >= 0),
    billable   boolean not null,
    job_id     uuid,
    client_id  uuid,
    deleted    boolean not null default false,
    updated_at timestamptz not null,
    primary key (firm_id, entry_id)
);
create index time_entry_fact_member on time_entry_fact (firm_id, member_id, day);
create index time_entry_fact_job on time_entry_fact (firm_id, job_id);

-- A member's absence (identity.member.absence_set.v1): dates only, never a reason. The event names the membership;
-- member_directory (identity.member.joined.v1) turns it into the account id the other read models use.
create table absence_fact (
    firm_id       uuid not null,
    absence_id    uuid not null,
    membership_id uuid not null,
    from_date     date not null,
    to_date       date not null,
    updated_at    timestamptz not null,
    primary key (firm_id, absence_id)
);
create index absence_fact_membership on absence_fact (firm_id, membership_id, from_date);

create table member_directory (
    firm_id       uuid not null,
    membership_id uuid not null,
    account_sub   text not null,
    primary key (firm_id, membership_id)
);

-- The search index (search.doc.upserted.v1 / removed.v1): one row per record a source announced. `label` is the name or
-- number exactly as the source shows it unsealed (a removed record keeps its row, label emptied, so a replayed older
-- upsert cannot bring it back); `search_text` is its lower-cased, unaccented form (trigram matching,
-- Cyrillic and Latin) and `search_vector` its full-text form, both computed when the row is written. The extensions
-- live in schema public (they are trusted: the database owner may create them) and are always called qualified.
create extension if not exists unaccent with schema public;
create extension if not exists pg_trgm with schema public;

create table search_doc (
    firm_id       uuid not null,
    doc_type      text not null check (doc_type in ('client', 'entity', 'person', 'job', 'file', 'invoice')),
    doc_id        uuid not null,
    client_id     uuid,
    state         text,
    label         text not null check (length(label) <= 200),
    search_text   text not null,
    search_vector tsvector not null,
    removed       boolean not null default false,
    updated_at    timestamptz not null,
    primary key (firm_id, doc_type, doc_id)
);
create index search_doc_trigram on search_doc using gin (search_text public.gin_trgm_ops);
create index search_doc_vector on search_doc using gin (search_vector);

alter table time_entry_fact enable row level security;
alter table time_entry_fact force row level security;
create policy time_entry_fact_firm on time_entry_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table absence_fact enable row level security;
alter table absence_fact force row level security;
create policy absence_fact_firm on absence_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table member_directory enable row level security;
alter table member_directory force row level security;
create policy member_directory_firm on member_directory
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table search_doc enable row level security;
alter table search_doc force row level security;
create policy search_doc_firm on search_doc
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
