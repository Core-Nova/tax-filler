-- "Your details" for Appendix 10 (DX12b): the spouse of the young-family relief (Part V т. 3 and т. 6: names, personal
-- number, who signed the loan) and the address of the repaired home (Part VIII т. 3.1 to 3.5). Each is one JSON object,
-- field-encrypted like the personal number (AES-256-GCM, base64(iv | ciphertext | tag), key id next to it).
alter table taxpayer_details
    add column spouse_enc        text,
    add column spouse_kid        text,
    add column repaired_home_enc text,
    add column repaired_home_kid text,
    add constraint taxpayer_details_spouse_sealed check ((spouse_enc is null) = (spouse_kid is null)),
    add constraint taxpayer_details_repaired_home_sealed check ((repaired_home_enc is null) = (repaired_home_kid is null));
