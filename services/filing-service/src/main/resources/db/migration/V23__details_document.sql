-- CY10: the person's details as one sealed document. Expand step of expand-then-contract.
--
-- details_enc / details_kid    the personal data of "Your details" that the pack's details.yaml marks sealed (personal
--                              number, IBAN, address, tax residence, children, spouse, repaired home) as one JSON
--                              document, field-encrypted like the columns (AES-256-GCM, base64(iv | ciphertext | tag),
--                              key id next to it; associated data case id + details_enc).
-- details_schema_version       the details schema version the document was written with (details.yaml schemaVersion),
--                              plain, so documents of an old version can be found without opening them.
--
-- The application fills the document: V24 (DetailsDocumentMigration, Kotlin, it needs the field keys) seals one for
-- every existing row from its columns. This release reads the document and still writes the columns; the columns go
-- one release later (services/filing-service/db/next-release/drop_bg_detail_columns.sql).
alter table taxpayer_details
    add column details_enc            text,
    add column details_kid            text,
    add column details_schema_version integer,
    add constraint taxpayer_details_document_sealed check ((details_enc is null) = (details_kid is null)),
    add constraint taxpayer_details_document_version check ((details_enc is null) = (details_schema_version is null));

-- A pod of the previous release writes the columns only and leaves the document as it was, which would then be stale.
-- An update that keeps the document unchanged therefore clears it, and the row is read from its columns until the next
-- save. This release seals a new document (a new IV) on every save, so its own writes always change it.
create function taxpayer_details_clear_stale_document() returns trigger
    language plpgsql as
$$
begin
    if new.details_enc is not distinct from old.details_enc then
        new.details_enc := null;
        new.details_kid := null;
        new.details_schema_version := null;
    end if;
    return new;
end
$$;

create trigger taxpayer_details_clear_stale_document
    before update on taxpayer_details
    for each row
    when (old.details_enc is not null)
execute function taxpayer_details_clear_stale_document();
