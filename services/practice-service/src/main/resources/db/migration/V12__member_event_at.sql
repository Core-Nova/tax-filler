-- practice-service (AF56): when identity last announced something about a member (joined, roles changed, deactivated),
-- by the event's occurredAt. Roles learned from a member's own token count only when the token was issued after it, so
-- a token from before a demotion or a deactivation (valid up to its expiry) cannot write the old roles back.

create table member_event_at (
    firm_id    uuid not null,
    member_sub text not null,
    at         timestamptz not null,
    primary key (firm_id, member_sub)
);

alter table member_event_at enable row level security;
alter table member_event_at force row level security;
create policy member_event_at_firm on member_event_at
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
