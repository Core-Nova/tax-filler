-- AF05, absence and cover: identity's memberships and absences (libs/records RecordsSchema.ABSENCE_TABLES), so that a
-- triage item the snooze sweep wakes for a member who is away goes to their cover.

-- A membership id to the account id triage items use (identity.member.joined.v1, and the account ids absence_set names).
create table member_directory (
    firm_id       uuid not null,
    membership_id uuid not null,
    account_sub   text not null,
    primary key (firm_id, membership_id)
);

-- identity's absences (identity.member.absence_set.v1): dates and the covering membership, never a reason. A removed
-- one (absence_removed.v1) keeps its row without dates, so a late or redelivered absence_set cannot bring it back.
create table member_absence (
    firm_id             uuid not null,
    absence_id          uuid not null,
    membership_id       uuid not null,
    from_date           date,
    to_date             date,
    cover_membership_id uuid,
    primary key (firm_id, absence_id),
    check ((from_date is null) = (to_date is null))
);
create index member_absence_dates on member_absence (firm_id, from_date, to_date);

-- The list filter `coveredFor`: what the system gave to the cover of a member who was away.
create index triage_item_covered on triage_item (firm_id, (data ->> 'coveredFor')) where data ->> 'coveredFor' is not null;

alter table member_directory enable row level security;
alter table member_directory force row level security;
create policy member_directory_firm on member_directory
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table member_absence enable row level security;
alter table member_absence force row level security;
create policy member_absence_firm on member_absence
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
