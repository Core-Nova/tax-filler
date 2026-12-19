-- compliance-service (AX09 leftover): the status of a client group as practice-service last reported it
-- (practice.client.status_changed.v1), so a file created for a client who is already former gets keepUntil at once.
-- `since` is the event time of the change that set the current status; an older or repeated event changes nothing.
create table client_status (
    firm_id   uuid not null,
    client_id uuid not null,
    status    text not null,
    since     timestamptz not null,
    primary key (firm_id, client_id)
);

alter table client_status enable row level security;
alter table client_status force row level security;
create policy client_status_firm on client_status
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
