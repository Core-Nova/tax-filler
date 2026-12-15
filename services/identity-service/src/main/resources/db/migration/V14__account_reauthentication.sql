-- Re-authentication before account deletion of an account without a password (ADR 0002 follow-up). The owner asks for a
-- ticket with their own token (bound to its session id, `sid`), opens identity's confirmation page, signs in again with
-- the linked Google account, and identity records the proof here. Deleting the account then takes the proof once, from
-- the same session, within a few minutes. Only the SHA-256 of the ticket is stored; no Google token, subject or address.
-- Only adds a table (expand only).
create table account_reauthentication (
    id                uuid        primary key,
    user_id           uuid        not null references app_user (id) on delete cascade,
    purpose           text        not null check (purpose in ('delete_account')),
    session_id        text        not null check (length(session_id) between 1 and 255),
    ticket_hash       text        not null unique,
    ticket_expires_at timestamptz not null,
    ticket_used_at    timestamptz,
    proven_at         timestamptz,
    proof_expires_at  timestamptz,
    used_at           timestamptz,
    created_at        timestamptz not null
);

create index account_reauthentication_user on account_reauthentication (user_id, purpose);
