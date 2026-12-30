-- compliance-service: earlier review rounds of AML files, and a hold on deletion.

-- One row per closed review round of an AML file: a re-review works on the same file, so the round before it is kept as
-- it stood. Only which round, when it closed and who opened the next one; its content (answers, checks, owners,
-- documents, rating, preparer, approver) is one sealed object in sealed_content (record_type 'aml_round', record_id =
-- this id), so a key rotation covers it. A round is deleted with its file.
create table aml_round (
    id          uuid primary key,
    firm_id     uuid not null,
    aml_file_id uuid not null,
    round       integer not null check (round >= 1),
    closed_at   timestamptz not null,
    closed_by   text not null,
    unique (firm_id, aml_file_id, round)
);

-- Read, add and delete in the row's own firm; there is no policy for update, so a round never changes.
alter table aml_round enable row level security;
alter table aml_round force row level security;
create policy aml_round_read on aml_round for select
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
create policy aml_round_add on aml_round for insert
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
create policy aml_round_delete on aml_round for delete
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- A file a partner holds (data.hold) is not visible to the retention sweep at all, so a replica of the previous release
-- does not delete it during a rollout either.
alter policy aml_file_retention_sweep on aml_file
    using ((data ->> 'keepUntil') is not null and (data -> 'hold') is null
        and current_setting('app.retention_sweep', true) = 'on');
