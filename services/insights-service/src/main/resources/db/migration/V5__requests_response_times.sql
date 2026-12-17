-- AF26: what the "clients waiting on documents" and "response times" reports need. Ids, codes and instants only.
-- Every new table has firm_id and forced row-level security, like V1.

-- A document request of work-service (work.request.sent.v1 / .completed.v1). The newest sent and completed instants are
-- kept apart, so the two events can arrive in any order: the request is open while it was not completed after its
-- latest (re)opening.
create table request_fact (
    firm_id      uuid not null,
    request_id   uuid not null,
    client_id    uuid not null,
    sent_at      timestamptz,
    completed_at timestamptz,
    updated_at   timestamptz not null,
    primary key (firm_id, request_id)
);
create index request_fact_client on request_fact (firm_id, client_id);

-- A triage item of conversation-service (item_created / item_changed): when it arrived, and its newest state, assignee
-- and client group. `opened_at` is null when only a change was seen (the creation fell out of the stream).
create table triage_fact (
    firm_id     uuid not null,
    item_id     uuid not null,
    opened_at   timestamptz,
    state       text not null,
    assignee_id text,
    client_id   uuid,
    state_at    timestamptz not null,
    primary key (firm_id, item_id)
);
create index triage_fact_assignee on triage_fact (firm_id, assignee_id);

alter table request_fact enable row level security;
alter table request_fact force row level security;
create policy request_fact_firm on request_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table triage_fact enable row level security;
alter table triage_fact force row level security;
create policy triage_fact_firm on triage_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
