-- billing-service (V50): who the firm is on the invoices it issues (name, address, identification and VAT number),
-- whether it is registered for VAT, and the ground it writes on lines without VAT while it is not. Expand only: nullable
-- columns, null (not stated yet) for every firm; nothing is issued until they are stated. Each issued document carries
-- its own copy in `invoice.data`, so documents issued before this are not changed. Never logged and never in an event.
alter table billing_settings
    add column issuer_name                  text check (issuer_name is null or length(issuer_name) between 1 and 200),
    add column issuer_address               text check (issuer_address is null or length(issuer_address) between 1 and 300),
    add column issuer_identification_number text
        check (issuer_identification_number is null or length(issuer_identification_number) between 2 and 30),
    add column issuer_vat_number            text check (issuer_vat_number is null or length(issuer_vat_number) between 4 and 15),
    add column vat_registered               boolean,
    add column no_vat_reason                text check (no_vat_reason is null or length(no_vat_reason) between 1 and 200);
