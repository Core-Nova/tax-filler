-- AX11: preferences per account, device tokens for push and one delivery record per (command, account, channel).
-- No address, phone number, message text or push token in clear: the delivery record holds the event key, the
-- channel, ids (refs) and how it went; the text is rebuilt from the catalogue when it is sent or shown.

-- One row per account that changed something; an account without a row has the catalogue defaults.
create table notification_preference (
    account_id  uuid primary key,
    locale      text not null default 'bg' check (locale in ('bg', 'en')),
    -- quiet hours in Europe/Sofia; both null = none. start > end spans midnight (22:00 to 07:00).
    quiet_start time,
    quiet_end   time,
    updated_at  timestamptz not null,
    check ((quiet_start is null) = (quiet_end is null))
);

-- A channel the account switched on or off for one catalogue key; absent = the catalogue default.
create table notification_setting (
    account_id uuid not null,
    event_key  text not null,
    channel    text not null check (channel in ('email', 'push', 'sms', 'viber', 'in_app')),
    enabled    boolean not null,
    updated_at timestamptz not null,
    primary key (account_id, event_key, channel)
);

-- Expo push tokens, sealed with AES-256-GCM (key id kept for rotation). token_index is an HMAC of the token so a
-- re-registration finds its row without decrypting; one device belongs to one account at a time.
create table device_token (
    id            uuid primary key,
    account_id    uuid not null,
    token_index   text not null unique,
    token_sealed  text not null,
    key_id        text not null,
    platform      text not null check (platform in ('ios', 'android', 'web')),
    registered_at timestamptz not null,
    last_seen_at  timestamptz not null
);

create index device_token_account on device_token (account_id);

-- One delivery per (command, account, channel): idempotent under redelivery of notify.requested. in_app rows are
-- the account's inbox (read_at). refs are the command's ids, for the link.
create table notification_delivery (
    id          uuid primary key,
    event_id    uuid not null,
    firm_id     uuid not null,
    account_id  uuid not null,
    event_key   text not null,
    channel     text not null check (channel in ('email', 'push', 'sms', 'viber', 'in_app')),
    status      text not null check (status in ('scheduled', 'sending', 'retrying', 'sent', 'failed', 'skipped')),
    attempts    integer not null default 0,
    refs        jsonb not null default '{}',
    due_at      timestamptz not null,
    provider_id text,
    failure     text,
    read_at     timestamptz,
    created_at  timestamptz not null,
    updated_at  timestamptz not null,
    unique (event_id, account_id, channel)
);

create index notification_delivery_due on notification_delivery (due_at) where status in ('scheduled', 'retrying', 'sending');
create index notification_delivery_inbox on notification_delivery (account_id, created_at) where channel = 'in_app';
