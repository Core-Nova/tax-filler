-- Accounts. No tax identifiers live here: those belong to the tax case in filing-service.
create table app_user (
    id              uuid primary key,
    email           text not null,
    email_verified  boolean not null default false,
    password_hash   text not null,
    status          text not null default 'active' check (status in ('active', 'locked', 'deleted')),
    failed_logins   integer not null default 0,
    locked_until    timestamptz,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);

-- one account per address, compared without case
create unique index app_user_email_key on app_user (lower(email));

create table role_assignment (
    user_id    uuid not null references app_user (id) on delete cascade,
    role       text not null check (role in ('TAX_USER', 'ACCOUNTANT', 'SUPPORT', 'ADMIN')),
    granted_at timestamptz not null default now(),
    primary key (user_id, role)
);

-- one-time links: only a hash of the token is stored
create table one_time_token (
    token_hash  text primary key,
    user_id     uuid not null references app_user (id) on delete cascade,
    purpose     text not null check (purpose in ('verify_email', 'reset_password')),
    expires_at  timestamptz not null,
    used_at     timestamptz
);

create index one_time_token_user on one_time_token (user_id, purpose);

create table consent (
    user_id  uuid not null references app_user (id) on delete cascade,
    kind     text not null,
    version  text not null,
    given_at timestamptz not null default now(),
    primary key (user_id, kind, version)
);
