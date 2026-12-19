-- AX12: the meetings work-service announces (work.meeting.changed.v1) for the member's Today view and the planner.
-- Ids, instants and the status code only: never a title, place, note, link or name. A deleted meeting keeps its row
-- (deleted = true) so that a late or repeated older event cannot bring it back (the same pattern as absence_fact).
-- Forced row-level security like V1.
create table meeting_fact (
    firm_id    uuid        not null,
    meeting_id uuid        not null,
    client_id  uuid,
    host_id    text,
    starts_at  timestamptz not null,
    ends_at    timestamptz,
    status     text        not null,
    deleted    boolean     not null default false,
    updated_at timestamptz not null,
    primary key (firm_id, meeting_id)
);

create index meeting_fact_starts on meeting_fact (firm_id, starts_at);

alter table meeting_fact enable row level security;
alter table meeting_fact force row level security;
create policy meeting_fact_firm on meeting_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
