-- AF05, absence and cover: an absence identity removed (identity.member.absence_removed.v1) keeps its row without
-- dates, so a late or redelivered absence_set of the same id cannot bring it back (libs/records AbsenceProjection).
-- Rows without dates match no period, for the previous release too.
alter table member_absence alter column from_date drop not null;
alter table member_absence alter column to_date drop not null;
alter table member_absence add constraint member_absence_dates_both check ((from_date is null) = (to_date is null));

-- The list filter `coveredFor`: what the system gave to the cover of a member who was away.
create index task_covered on task (firm_id, (data ->> 'coveredFor')) where data ->> 'coveredFor' is not null;
create index job_covered on job (firm_id, (data ->> 'coveredFor')) where data ->> 'coveredFor' is not null;
