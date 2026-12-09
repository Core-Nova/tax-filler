-- practice-service (AX09): the AML gate. With the flag firm.aml_required on for a firm, a prospect becomes a client
-- only once compliance-service approved an AML file of the group (compliance.aml.approved.v1). One row per client
-- group: the approved file (ids only) and, while a signed proposal or a started engagement waits for it, since when.
create table client_aml_gate (
    firm_id       uuid not null,
    client_id     uuid not null,
    aml_file_id   uuid,
    approved_at   timestamptz,
    waiting_since timestamptz,
    primary key (firm_id, client_id)
);

alter table client_aml_gate enable row level security;
alter table client_aml_gate force row level security;
create policy client_aml_gate_firm on client_aml_gate
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
