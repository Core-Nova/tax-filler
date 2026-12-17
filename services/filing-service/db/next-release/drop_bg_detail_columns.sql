-- contract: CY10 drops the per-field sealed columns of taxpayer_details one release after the sealed details document
-- (V23, V24) became the only thing read. NOT APPLIED: this file is outside db/migration on purpose. Apply it in the
-- release after the one that shipped V23/V24, when no pod of the release before is left:
--   1. move it to src/main/resources/db/migration/ under the next free version number (V<n>__drop_bg_detail_columns.sql);
--   2. in the same change stop writing the columns: TaxpayerDetailsRow, TaxpayerDetailsRepository and
--      TaxpayerDetailsMapper.toRow/fromColumns lose egn, iban, address, tax_residence, children, spouse, repaired_home,
--      and DetailsDocumentMigration is kept (Flyway must still resolve V24) but finds no row without a document;
--   3. a row still without a document at that point (written by the previous release and never saved since) would lose
--      its data: run the step below first, which fails while one exists, and save those cases from the new release.
do $$
begin
    if exists (select 1 from taxpayer_details where details_enc is null) then
        raise exception 'taxpayer_details rows without a details document exist; seal them before dropping the columns';
    end if;
end
$$;

drop trigger taxpayer_details_clear_stale_document on taxpayer_details;
drop function taxpayer_details_clear_stale_document();

alter table taxpayer_details
    drop constraint taxpayer_details_children_sealed,
    drop constraint taxpayer_details_spouse_sealed,
    drop constraint taxpayer_details_repaired_home_sealed,
    drop column egn_enc,
    drop column egn_kid,
    drop column iban_enc,
    drop column iban_kid,
    drop column address_enc,
    drop column address_kid,
    drop column tax_residence,
    drop column children_enc,
    drop column children_kid,
    drop column spouse_enc,
    drop column spouse_kid,
    drop column repaired_home_enc,
    drop column repaired_home_kid;
