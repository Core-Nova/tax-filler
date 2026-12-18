-- AF36: the weekly working hours work-service announces (work.capacity.changed.v1): a member's own, or the firm's default
-- (member_sub = ''). A removal keeps the row with no hours, so a late or repeated older set does not bring the hours back
-- (the same pattern as absence_fact). Ids and hours only. Forced row-level security like V1.
create table capacity_fact (
    firm_id      uuid not null,
    member_sub   text not null default '',
    weekly_hours numeric(5, 2),
    updated_at   timestamptz not null,
    primary key (firm_id, member_sub)
);

alter table capacity_fact enable row level security;
alter table capacity_fact force row level security;
create policy capacity_fact_firm on capacity_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
