-- practice-service (V45, used by V44 and the firm's public page): who the firm is in law, once per firm: name, seat,
-- address, phone, e-mail, register entry and VAT registration (ЗЕТ чл. 4, ал. 1; ЗЗП чл. 47, ал. 1 [verify]). The full
-- text of a power of attorney names the firm from it. A row may be incomplete; the service says what is missing and
-- refuses what needs it whole. Firm data, never a client's. Same forced row-level security on firm_id as V1.
create table firm_legal_details (
    firm_id        uuid primary key,
    name           text check (name is null or length(name) between 1 and 160),
    seat           text check (seat is null or length(seat) between 1 and 120),
    address        text check (address is null or length(address) between 1 and 300),
    phone          text check (phone is null or length(phone) between 1 and 30),
    email          text check (email is null or length(email) between 3 and 254),
    register_entry text check (register_entry is null or length(register_entry) between 1 and 160),
    vat_registered boolean,
    vat_number     text check (vat_number is null or vat_number ~ '^[A-Z]{2}[0-9A-Z]{2,12}$'),
    version        integer not null default 1,
    updated_at     timestamptz not null,
    updated_by     text not null,
    check (vat_number is null or vat_registered)
);

alter table firm_legal_details enable row level security;
alter table firm_legal_details force row level security;
create policy firm_legal_details_firm on firm_legal_details
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
