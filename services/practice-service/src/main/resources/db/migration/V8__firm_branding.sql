-- practice-service (AF27, flag firm.portal_branding): how a firm's client portal looks. One row per firm: the name shown
-- to its clients, one accent colour with the text colour that keeps WCAG AA contrast on it, and a small PNG or JPEG
-- logo (bytes kept here, at most 100 KB; the service checks the type from the bytes). Firm data, never a person's.
-- Same forced row-level security on firm_id as V1; the public read binds the firm named in its path.

create table firm_branding (
    firm_id         uuid primary key,
    display_name    text check (display_name is null or length(display_name) between 1 and 80),
    accent_colour   text check (accent_colour is null or accent_colour ~ '^#[0-9a-f]{6}$'),
    on_accent       text check (on_accent is null or on_accent ~ '^#[0-9a-f]{6}$'),
    logo            bytea check (logo is null or octet_length(logo) between 1 and 102400),
    logo_type       text check (logo_type is null or logo_type in ('image/png', 'image/jpeg')),
    logo_sha256     text check (logo_sha256 is null or logo_sha256 ~ '^[0-9a-f]{64}$'),
    version         integer not null default 1,
    updated_at      timestamptz not null,
    updated_by      text not null,
    check ((accent_colour is null) = (on_accent is null)),
    check ((logo is null) = (logo_type is null) and (logo is null) = (logo_sha256 is null))
);

alter table firm_branding enable row level security;
alter table firm_branding force row level security;
create policy firm_branding_firm on firm_branding
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
