-- Once-per-case usage events (contracts/events/usage.md): the moment the event was handed out.
-- The marker is set by an atomic "update ... where marker is null", so two requests cannot both publish.
alter table tax_case add column first_answer_event_at timestamptz;
alter table tax_case add column documents_started_event_at timestamptz;

-- Cases that already have answers or documents must not announce a "first" again.
update tax_case set first_answer_event_at = now() where exists (select 1 from answer a where a.case_id = tax_case.id);
update tax_case set documents_started_event_at = now() where exists (select 1 from item i where i.case_id = tax_case.id);
