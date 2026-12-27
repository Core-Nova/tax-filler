-- TX30: work-service says when a deadline it warned about is over (met, deleted or moved). The row stays, so that an older
-- warning delivered late cannot bring it back; reports leave it out.
alter table deadline_fact drop constraint deadline_fact_state_check;
alter table deadline_fact add constraint deadline_fact_state_check check (state in ('due_soon', 'missed', 'closed'));
