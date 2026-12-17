-- contract: AC01 makes taxpayer_details.taxpayer_id required one release after V25 added and backfilled it. NOT APPLIED:
-- this file is outside db/migration on purpose. Apply it in the release after the one that shipped V25, when no pod of
-- the release before is left: move it to src/main/resources/db/migration/ under the next free version number. The trigger
-- taxpayer_details_fill_taxpayer stays (it fills the column on insert, so the application need not name it).
do $$
begin
    if exists (select 1 from taxpayer_details where taxpayer_id is null) then
        raise exception 'taxpayer_details rows without a taxpayer exist; backfill them from tax_case first';
    end if;
end
$$;

alter table taxpayer_details alter column taxpayer_id set not null;
