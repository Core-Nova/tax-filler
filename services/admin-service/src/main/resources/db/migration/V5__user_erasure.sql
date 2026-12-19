-- M14 / OP08: accounts whose support correspondence was erased: the user id and the time only. Makes the erasure
-- idempotent (`user.erasure_completed` goes to the outbox once per person, V3). Holds no name, address or text.
create table erased_user (
    user_id   uuid primary key,
    erased_at timestamptz not null
);
