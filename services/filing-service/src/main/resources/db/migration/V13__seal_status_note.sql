-- PV11: the client's note on a returned case is free text and may name people or amounts, so it is sealed
-- like the other personal columns (AES-GCM, bound to the case id and column name). The plain column from V12
-- never left development builds; any value in it is dropped.
alter table tax_case
    drop column status_note,
    add column status_note_enc text,
    add column status_note_kid text,
    add constraint tax_case_status_note_sealed check ((status_note_enc is null) = (status_note_kid is null));
