-- AF28: `clientId` of audit.decision.v1 (minor, additive change to schemaVersion 1): the client group the decided record
-- belongs to, null outside a client and for every record stored before the field existed. Hashed only when set
-- (DecisionRecords.canonicalJson), so the rows already in the chain verify unchanged. Adding a column is DDL, which the
-- append-only trigger (row-level UPDATE/DELETE) does not see; no existing row is changed.
alter table decision_record add column client_id text;

-- A firm's access log of one client (GET /v1/audit/firm?clientId=): "who opened which client", newest first.
create index decision_record_firm_client
    on decision_record (firm_id, client_id, decided_at desc, decision_id desc)
    where client_id is not null;
