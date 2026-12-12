-- U11 to U13: the suppression list for bounces and complaints, the replay guard of the provider webhook and the
-- account's e-mail preferences per category (one-click unsubscribe).
-- No address in clear anywhere: the suppression list holds an HMAC of the normalised address under a key from the
-- configuration, so the table cannot be read back into addresses.

create table email_suppression (
    address_hash text primary key,
    reason       text not null check (reason in ('hard_bounce', 'complaint')),
    -- the account the provider's message id pointed to, when it did; erased with the account (user.deleted)
    user_id      uuid,
    created_at   timestamptz not null,
    updated_at   timestamptz not null
);

create index email_suppression_user on email_suppression (user_id) where user_id is not null;

-- Provider event ids seen: a repeat of an event does nothing. No address, no body.
create table email_event (
    event_id    text primary key,
    type        text not null,
    received_at timestamptz not null
);

-- A category the account switched off; absent = on. Only categories that may be unsubscribed are ever stored.
create table email_preference (
    account_id uuid not null,
    category   text not null,
    enabled    boolean not null,
    updated_at timestamptz not null,
    primary key (account_id, category)
);

-- The webhook finds the account of a message by the provider's message id.
create index message_log_provider on message_log (provider_id) where provider_id is not null;

-- Two more final statuses of a message: the address is on the suppression list, the account unsubscribed.
-- contract: the old check is replaced by a wider one in the same migration, so the previous release's statuses stay valid.
alter table message_log drop constraint message_log_status_check;
alter table message_log add constraint message_log_status_check
    check (status in ('pending', 'sent', 'failed', 'refused', 'dead', 'suppressed', 'unsubscribed'));
