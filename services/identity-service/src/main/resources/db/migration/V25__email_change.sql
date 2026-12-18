-- G17a: a change of the account's e-mail waiting for the new address to confirm it. Only the SHA-256 of the link token is
-- stored. The new address is kept until the change is confirmed, replaced, expired and purged (a few days), or the account
-- is erased (AccountErasureRepository.DEPENDENT_TABLES). One open change per account: a new request ends the older one.
create table email_change (
    id           uuid primary key,
    user_id      uuid not null references app_user (id) on delete cascade,
    new_email    text not null,
    token_hash   text not null unique,
    created_at   timestamptz not null,
    expires_at   timestamptz not null,
    confirmed_at timestamptz,
    ended_at     timestamptz
);

create index email_change_user on email_change (user_id, created_at);
create index email_change_address on email_change (lower(new_email), created_at);
