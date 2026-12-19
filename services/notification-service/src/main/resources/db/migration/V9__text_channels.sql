-- AF21: phone texts (SMS, Viber). Nothing here holds a phone number, a text or a code.
--
-- text_preference  per account: the explicit Viber opt-in (off unless the person switched it on). Erased with the account.
-- text_stop        numbers that asked to stop (the provider's STOP keyword through the webhook, or the person in the
--                  settings): the keyed hash of the number (HMAC-SHA256 under NOTIFICATION_ADDRESS_HASH_KEY), never the
--                  number. A stopped number gets no notice by SMS or Viber until the person opts in again.
-- text_event       ids of webhook events already handled (replay protection), kept 30 days.
-- text_cost        one row per text sent: channel, segments, price and currency from configuration, and the firm the
--                  notice belongs to (null for a person's own message such as a verification code). No account, number
--                  or content: money for the firm's bill, nothing about whom it went to.
create table text_preference (
    account_id   uuid primary key,
    viber_opt_in boolean not null default false,
    updated_at   timestamptz not null
);

create table text_stop (
    phone_hash text primary key,
    source     text not null check (source in ('keyword', 'settings')),
    stopped_at timestamptz not null
);

create table text_event (
    event_id    text primary key,
    received_at timestamptz not null
);

create table text_cost (
    id         uuid primary key,
    firm_id    uuid,
    channel    text not null check (channel in ('sms', 'viber')),
    segments   integer not null check (segments > 0),
    unit_price numeric(12, 4) not null,
    amount     numeric(12, 4) not null,
    currency   text not null,
    created_at timestamptz not null
);

create index text_cost_firm on text_cost (firm_id, created_at);
