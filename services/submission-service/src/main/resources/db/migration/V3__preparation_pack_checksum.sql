-- PV17, expand step: the rule pack checksum the snapshot's computation was made with (tax-engine `packChecksum`).
-- Nullable: preparations made before this migration have none. The immutability trigger only blocks UPDATE and
-- DELETE of rows, so adding a column is allowed; rows are still written once.
alter table preparation add column rule_pack_checksum text;
