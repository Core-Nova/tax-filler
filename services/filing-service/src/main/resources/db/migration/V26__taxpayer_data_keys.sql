-- AC09: one data key (DEK) per taxpayer, stored only wrapped by a key-encryption key (KEK) of FILING_DATA_KEKS. The
-- personal fields of the taxpayer's cases are sealed with it (key id `dek:1` in the `<col>_kid` columns); values sealed
-- with the service-wide field keys (FILING_FIELD_KEYS) stay readable by their key id and are moved over by the re-seal
-- job (TaxpayerResealService). filing-service keeps the wrapped keys of the taxpayers it holds data for; no other
-- service reads this table (each service keeps its own, as document-service does for its objects).
--
-- taxpayer_id   tax_case.taxpayer_id (identity-service taxpayer.id). No foreign key: the key outlives no case, but a
--               taxpayer has a key before and after any one case.
-- kek_id        the KEK that wrapped the key (rotation: rewrapped to the active KEK by the job), null once shredded.
-- wrapped_key   base64(iv | wrapped DEK | tag), associated data "dek|<taxpayer id>"; null once shredded.
-- shredded_at   crypto-shred (account erasure): the wrapped key is destroyed and the row stays as a tombstone, so a later
--               write cannot silently start a new key for an erased taxpayer and the time of the shred is on record.
--
-- Expand only: a new table; nothing the previous release reads changes. The previous release cannot open values with
-- key id `dek:1`: the flag `privacy.taxpayer_keys` that writes them is switched on only after the rollout is complete.
create table taxpayer_data_key
(
    taxpayer_id  uuid primary key,
    kek_id       text,
    wrapped_key  text,
    created_at   timestamptz not null,
    rewrapped_at timestamptz,
    shredded_at  timestamptz,
    constraint taxpayer_data_key_wrapped check ((kek_id is null) = (wrapped_key is null)),
    constraint taxpayer_data_key_shredded check ((shredded_at is null) = (wrapped_key is not null))
);

create index taxpayer_data_key_kek on taxpayer_data_key (kek_id) where kek_id is not null;
