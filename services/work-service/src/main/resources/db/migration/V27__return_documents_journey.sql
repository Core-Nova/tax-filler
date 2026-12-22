-- work-service (AF58, AF59, AF60): the individual client's return.
--
-- client_case: filing-service's firm client cases (case.created with firmId), so a personal return job and the return's
-- document request find their case; `locked` follows case.status_changed (from awaiting_client_approval on, the answers
-- are locked and the sync changes nothing). Ids, the year and a flag only.
create table client_case (
    firm_id     uuid not null,
    case_id     uuid not null,
    client_id   uuid not null,
    tax_year    integer not null,
    taxpayer_id uuid,
    locked      boolean not null default false,
    created_at  timestamptz not null,
    primary key (firm_id, case_id)
);
create index client_case_client_year on client_case (firm_id, client_id, tax_year);

-- return_sync: the return requests waiting for a sync from filing's required list. A case event schedules the case
-- (debounced: `due_at` moves on with each answer); the sweep calls filing and, when filing or identity does not answer,
-- keeps the row and tries again later (`attempts`), so a trigger is never lost.
create table return_sync (
    firm_id  uuid not null,
    case_id  uuid not null,
    due_at   timestamptz not null,
    attempts integer not null default 0,
    primary key (firm_id, case_id)
);
create index return_sync_due on return_sync (due_at);

-- client_status: practice-service's client group statuses (practice.client.status_changed.v1), for the AML hold of a
-- personal return job (AF59). A client group whose status was never announced has no row.
create table client_status (
    firm_id    uuid not null,
    client_id  uuid not null,
    status     text not null,
    changed_at timestamptz not null,
    primary key (firm_id, client_id)
);

-- One return request per firm, client group and case.
create unique index doc_request_return_case on doc_request (firm_id, client_id, (data ->> 'caseId'))
    where data ->> 'caseId' is not null;

alter table client_case enable row level security;
alter table client_case force row level security;
create policy client_case_firm on client_case
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
-- case.answered names the case only: the consumer looks up its firm (app.case_lookup, transaction-local), then binds
-- that firm as usual. Nothing else is visible that way and nothing can be written.
create policy client_case_lookup on client_case for select
    using (current_setting('app.case_lookup', true) = 'on');

alter table return_sync enable row level security;
alter table return_sync force row level security;
create policy return_sync_firm on return_sync
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
-- The sweep reads which syncs are due (app.return_sync_sweep), then works in each firm's own transaction.
create policy return_sync_sweep on return_sync for select
    using (current_setting('app.return_sync_sweep', true) = 'on');

alter table client_status enable row level security;
alter table client_status force row level security;
create policy client_status_firm on client_status
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
