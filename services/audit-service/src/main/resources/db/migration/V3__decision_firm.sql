-- AX11: `firmId` of audit.decision.v1 (minor, additive change to schemaVersion 1): the firm the decided record belongs
-- to, null outside a firm and for every record stored before the field existed. Hashed only when set
-- (DecisionRecords.canonicalJson), so the rows already in the chain verify unchanged. Adding a column is DDL, which the
-- append-only trigger (row-level UPDATE/DELETE) does not see; no existing row is changed.
alter table decision_record add column firm_id text;

-- A firm's access log (GET /v1/audit/firm): the firm's records, newest first.
create index decision_record_firm
    on decision_record (firm_id, decided_at desc, decision_id desc)
    where firm_id is not null;
