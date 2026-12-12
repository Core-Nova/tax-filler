-- AF20: preferences per person. Mute a client or a thread, "urgent only" per firm, firm defaults for the channel grid
-- and a daily e-mail digest. Ids, keys, flags and hours only: no name, no address, no text.

-- A client or a conversation thread the account muted in one firm. until null = until switched off.
-- kind client: the `clientId` ref of a command; kind thread: its `threadId` ref.
create table notification_mute (
    account_id uuid not null,
    firm_id    uuid not null,
    kind       text not null check (kind in ('client', 'thread')),
    source_id  uuid not null,
    until      timestamptz,
    created_at timestamptz not null,
    primary key (account_id, firm_id, kind, source_id)
);

-- "Urgent only" of one account in one firm; absent = off.
create table notification_firm_mode (
    account_id  uuid not null,
    firm_id     uuid not null,
    urgent_only boolean not null,
    updated_at  timestamptz not null,
    primary key (account_id, firm_id)
);

-- The firm's own defaults for the grid, between the account's choice and the catalogue default; absent = catalogue default.
-- Nothing here touches notification_setting: an account's own choices are never rewritten by a default.
create table notification_firm_default (
    firm_id    uuid not null,
    event_key  text not null,
    channel    text not null check (channel in ('email', 'push', 'sms', 'viber', 'in_app')),
    enabled    boolean not null,
    updated_at timestamptz not null,
    primary key (firm_id, event_key, channel)
);

-- An account that wants its non-urgent e-mail gathered into one a day, at hour (0 to 23, Europe/Sofia).
-- last_day is the Sofia date of the digest last claimed: the claim is one conditional update, so two replicas never
-- send the same day's digest twice.
create table notification_digest (
    account_id uuid primary key,
    hour       smallint not null check (hour between 0 and 23),
    last_day   date,
    updated_at timestamptz not null
);

-- A delivery waiting for its account's digest.
-- contract: the old check is replaced by a wider one in the same migration, so the previous release's statuses stay valid.
alter table notification_delivery drop constraint notification_delivery_status_check;
alter table notification_delivery add constraint notification_delivery_status_check
    check (status in ('scheduled', 'sending', 'retrying', 'sent', 'failed', 'skipped', 'held'));

create index notification_delivery_held on notification_delivery (account_id, created_at) where status = 'held';
