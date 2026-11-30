-- PV09: `owner` of audit.decision.v1 (minor, additive change to schemaVersion 1): whose data the decision was about,
-- null for platform records, records not found and every record stored before the field existed. Hashed only when set
-- (DecisionRecords.canonicalJson), so the rows already in the chain verify unchanged. Adding a column is DDL, which the
-- append-only trigger (row-level UPDATE/DELETE) does not see; no existing row is changed.
alter table decision_record add column owner text;

-- "Who saw my data" for staff and service access: the owner's records, newest first.
create index decision_record_owner
    on decision_record (owner, decided_at desc, decision_id desc)
    where owner is not null;
