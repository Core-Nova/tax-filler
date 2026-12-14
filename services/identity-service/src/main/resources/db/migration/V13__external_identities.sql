-- GS03: outside accounts linked to an account (sign in with Google, ADR 0002). Linked by the provider's subject id,
-- never by address; nothing else from the provider is kept (no token, name or address). Removed with the account (M14).
create table external_identity (
    user_id    uuid        not null references app_user (id) on delete cascade,
    provider   text        not null check (provider in ('google')),
    subject    text        not null check (length(subject) between 1 and 255),
    linked_at  timestamptz not null,
    primary key (user_id, provider)
);

-- one account per outside identity; the primary key above allows at most one link per provider per account
create unique index external_identity_subject_key on external_identity (provider, subject);

-- GS07: the one-time ticket that starts linking Google from the account page (only its SHA-256 is stored).
-- Widening the check keeps every existing row valid (expand only).
alter table one_time_token drop constraint if exists one_time_token_purpose_check;
alter table one_time_token
    add constraint one_time_token_purpose_check check (purpose in ('verify_email', 'reset_password', 'link_google'));
