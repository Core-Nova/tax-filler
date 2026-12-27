-- TX31 (flag firm.deadline_generation): a member's decision that a deadline the rule pack leaves open does not apply to a
-- company or person in a year, so the next generation does not ask again. Ids, the rule's key and the member only; taking
-- the decision back deletes the row. Forced row-level security like V1.
create table deadline_not_applicable (
    firm_id    uuid not null,
    entity_id  uuid not null,
    rule_key   text not null check (rule_key ~ '^[a-z][a-z0-9_-]{0,59}$'),
    year       smallint not null check (year between 2020 and 2100),
    decided_by text not null,
    decided_at timestamptz not null,
    primary key (firm_id, year, entity_id, rule_key)
);

alter table deadline_not_applicable enable row level security;
alter table deadline_not_applicable force row level security;
create policy deadline_not_applicable_firm on deadline_not_applicable
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
