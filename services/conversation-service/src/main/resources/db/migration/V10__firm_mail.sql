-- AF14 (flag firm.mail): e-mail in and out. The firm's address on our mail domain (`<local_part>@<domain>`), optionally
-- its own domain and how far its DNS check got, the per-thread reply tokens of the reply address
-- (`<local_part>+r-<token>@<domain>`, SHA-256 only) and the Message-IDs each thread has seen, so a reply finds its thread
-- by In-Reply-To or References. No address of a person, no subject, no text here. No private DKIM key either: the
-- firm points `<selector>._domainkey` at our signing host by CNAME; the keys stay with the mail provider.

create table firm_mail_settings (
    firm_id           uuid primary key,
    local_part        text not null unique check (local_part ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
    display_name      text not null check (length(display_name) between 1 and 80),
    mailbox_id        uuid references mailbox (id) on delete set null,
    custom_domain     text unique check (custom_domain is null or custom_domain ~ '^[a-z0-9.-]{3,253}$'),
    custom_local_part text check (custom_local_part is null or custom_local_part ~ '^[a-z0-9._-]{1,64}$'),
    domain_status     text not null default 'none' check (domain_status in ('none','pending','verified','failed')),
    dkim_selector     text,
    checks            jsonb not null default '{}',
    checked_at        timestamptz,
    verified_at       timestamptz,
    updated_at        timestamptz not null,
    updated_by        text not null
);

create table reply_token (
    token_hash text primary key,
    firm_id    uuid not null,
    thread_id  uuid not null,
    created_at timestamptz not null
);
create index reply_token_thread on reply_token (firm_id, thread_id);

create table mail_header (
    firm_id    uuid not null,
    header_id  text not null,
    thread_id  uuid not null,
    direction  text not null check (direction in ('in','out')),
    created_at timestamptz not null,
    primary key (firm_id, header_id)
);
create index mail_header_thread on mail_header (firm_id, thread_id, created_at);

alter table firm_mail_settings enable row level security;
alter table firm_mail_settings force row level security;
create policy firm_mail_settings_firm on firm_mail_settings
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table reply_token enable row level security;
alter table reply_token force row level security;
create policy reply_token_firm on reply_token
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table mail_header enable row level security;
alter table mail_header force row level security;
create policy mail_header_firm on mail_header
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- Raw inbound mail carries no firm: after the relay's signature (or the Mailpit poll in development), the service names
-- the recipient's local part or verified domain (app.mail_route / app.mail_domain, transaction-local) and may read that
-- one settings row to learn the firm; a reply address names its token hash (app.reply_token). Select only.
create policy firm_mail_settings_route on firm_mail_settings for select
    using (local_part = nullif(current_setting('app.mail_route', true), '')
        or (domain_status = 'verified' and custom_domain = nullif(current_setting('app.mail_domain', true), '')));
create policy reply_token_route on reply_token for select
    using (token_hash = nullif(current_setting('app.reply_token', true), ''));
