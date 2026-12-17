-- AC01: every case and every details row is keyed by the taxpayer (identity-service, table `taxpayer`). tax_case has
-- named its taxpayer since V1 (`taxpayer_id`): a person's own taxpayer has the person's account id, so every existing
-- value already is a taxpayer id and nothing is rewritten. A managed taxpayer (AC06) has an id of its own and its cases
-- also carry `workspace_id`, the custodian workspace (V22).
--
-- taxpayer_details.taxpayer_id  The taxpayer the details row describes (the case's). Expand step of expand-then-contract:
--                               nullable now, backfilled from the case, filled on insert by the trigger below (so a pod
--                               of the previous release, which inserts without it, still writes it); NOT NULL one
--                               release later (services/filing-service/db/next-release/taxpayer_details_taxpayer_not_null.sql).
alter table taxpayer_details add column taxpayer_id uuid;

update taxpayer_details d
   set taxpayer_id = c.taxpayer_id
  from tax_case c
 where c.id = d.case_id and d.taxpayer_id is null;

create index taxpayer_details_taxpayer on taxpayer_details (taxpayer_id);

create function taxpayer_details_fill_taxpayer() returns trigger
    language plpgsql as
$$
begin
    if new.taxpayer_id is null then
        select c.taxpayer_id into new.taxpayer_id from tax_case c where c.id = new.case_id;
    end if;
    return new;
end
$$;

create trigger taxpayer_details_fill_taxpayer
    before insert on taxpayer_details
    for each row
execute function taxpayer_details_fill_taxpayer();

comment on column tax_case.taxpayer_id is 'AC01: the taxpayer (identity-service taxpayer.id); a self taxpayer has the account id';
