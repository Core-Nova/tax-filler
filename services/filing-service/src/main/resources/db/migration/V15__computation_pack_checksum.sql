-- PV17, expand step: the checksum of the rule pack files (tax-engine `packChecksum`) next to the stored version, so a
-- result can be tied to the exact pack bytes. Nullable: results stored before this migration have none.
alter table computation add column rule_pack_checksum text;
