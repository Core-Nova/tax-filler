-- I16 / M14: accounts whose data this service erased after `user.deleted`. Holds the user id and the time
-- only; it makes the erasure idempotent (the confirmation is written to the outbox once) and is the record
-- that the erasure happened. Every table with case data hangs off tax_case with on delete cascade.
create table erased_user (
    user_id   uuid primary key,
    erased_at timestamptz not null
);
