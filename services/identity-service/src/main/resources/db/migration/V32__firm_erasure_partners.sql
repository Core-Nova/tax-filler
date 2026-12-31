-- V48 (ADR 0007), after the first review of it.
--
-- membership.partner_until  when the member last stopped being an active partner of the firm: deactivated, left with the
--   account, or the partner role taken away. Null: never was one, or is one now and always has been since they joined. The
--   second confirmation of a deletion asks it: somebody who was a partner a short time ago counts as another partner, so
--   nobody gets round them by removing them first.
--   Kept by a trigger, so that every path sets it, the previous release's too. The time is the database's.
-- Backfill: an inactive partner stopped at deactivated_at. Whether another changed membership (version above 1) lost the
--   partner role before this migration is not known: it counts as having been one until now, which only asks for a second
--   person for a while.
-- firm_erasure_request.taxpayer_ids  the managed taxpayers the firm's workspace held when the deletion started, sent with
--   every announcement (identity deletes its own rows of them soon after). Ids only.
-- Expand only: nullable and defaulted columns and a trigger that only fills a new one.
alter table membership add column partner_until timestamptz;

update membership
   set partner_until = case when 'partner' = any (roles) then coalesce(deactivated_at, now()) else now() end
 where not (status = 'active' and 'partner' = any (roles))
   and ('partner' = any (roles) or version > 1);

create function membership_partner_until() returns trigger language plpgsql as $$
begin
    if old.status = 'active' and 'partner' = any (old.roles)
        and not (new.status = 'active' and 'partner' = any (new.roles)) then
        new.partner_until := now();
    end if;
    return new;
end $$;
create trigger membership_partner_until before update on membership
    for each row execute function membership_partner_until();

alter table firm_erasure_request add column taxpayer_ids uuid[] not null default '{}';
