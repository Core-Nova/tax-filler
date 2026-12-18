-- AF05 (flag firm.absence_cover): open tasks due during an absence move to the cover. The sweep carries no firm: it
-- names itself (app.absence_sweep, transaction-local) and may read which firms have an absence running, then binds
-- each firm as usual. Nothing else is visible that way and nothing can be written.
create policy member_absence_sweep on member_absence for select
    using (current_setting('app.absence_sweep', true) = 'on');
