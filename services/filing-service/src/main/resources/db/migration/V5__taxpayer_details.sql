-- "Your details": who the taxpayer is, plus the computation inputs the questionnaire does not collect.
-- The personal number, IBAN and address are field-encrypted (AES-256-GCM): each *_enc column holds
-- base64(iv | ciphertext | tag) and the *_kid next to it the id of the key that sealed it.
create table taxpayer_details (
    case_id      uuid primary key references tax_case (id) on delete cascade,
    first_name   text,
    middle_name  text,
    last_name    text,
    egn_enc      text,
    egn_kid      text,
    iban_enc     text,
    iban_kid     text,
    address_enc  text,
    address_kid  text,
    phone        text,
    email        text,
    -- computation inputs (children.count, relief.*, advance.freelance), amounts as decimal strings
    details      jsonb not null default '{}'::jsonb,
    updated_by   uuid not null,
    updated_at   timestamptz not null default now(),
    check ((egn_enc is null) = (egn_kid is null)),
    check ((iban_enc is null) = (iban_kid is null)),
    check ((address_enc is null) = (address_kid is null))
);
