-- contract: AC01 makes document.taxpayer_id required one release after revision 0005 added and backfilled it. NOT
-- APPLIED: this file is outside the migrations on purpose. Apply it in the release after the one that shipped 0005, when
-- no pod of the release before is left, as a new Alembic revision (0006 or the next free one) running these statements.
-- The trigger document_fill_taxpayer stays until the code stops writing owner_id.
do $$
begin
    if exists (select 1 from document where taxpayer_id is null) then
        raise exception 'documents without a taxpayer exist; backfill them from owner_id first';
    end if;
end
$$;

alter table document alter column taxpayer_id set not null;
