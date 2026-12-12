-- AF05: an absence identity removed (identity.member.absence_removed.v1) keeps its row without dates, so a late or
-- redelivered absence_set of the same id cannot bring it back. Rows without dates match no period. The previous release
-- reads the same way: its date comparisons leave such rows out.
alter table absence_fact alter column from_date drop not null;
alter table absence_fact alter column to_date drop not null;
alter table absence_fact add constraint absence_fact_dates check ((from_date is null) = (to_date is null));
