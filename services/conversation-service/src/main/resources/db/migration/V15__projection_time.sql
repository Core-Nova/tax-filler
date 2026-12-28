-- conversation-service: when the newest event applied to a projected record happened (libs/records ProjectionClock). A failed
-- event is retried for hours, after newer ones about the same member, client or access were applied; it then changes
-- nothing. Rows stay when the projected row is deleted. Ids, a kind and a time only.

create table projection_time (
    firm_id uuid not null,
    kind    text not null,
    key     text not null,
    at      timestamptz not null,
    primary key (firm_id, kind, key)
);

alter table projection_time enable row level security;
alter table projection_time force row level security;
create policy projection_time_firm on projection_time
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
