-- "Your details" for forms 2005 and 2006 (DX10): the person's tax residence and the children of the declarations.
-- The children (names, personal numbers, birth dates, the other parent, the disability decision) are one JSON array,
-- field-encrypted like the personal number (AES-256-GCM, base64(iv | ciphertext | tag), key id next to it).
alter table taxpayer_details
    add column tax_residence text,
    add column children_enc  text,
    add column children_kid  text,
    add constraint taxpayer_details_children_sealed check ((children_enc is null) = (children_kid is null));
