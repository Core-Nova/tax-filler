-- X11 roles, X10 admin API, D06 second factor. Only widens constraints and adds tables or columns, so an
-- older build running against the same database keeps working.
alter table role_assignment drop constraint if exists role_assignment_role_check;
alter table role_assignment
    add constraint role_assignment_role_check
    check (role in ('TAX_USER', 'ACCOUNTANT', 'SUPPORT', 'ADMIN', 'ANALYST'));

alter table app_user drop constraint if exists app_user_status_check;
alter table app_user
    add constraint app_user_status_check
    check (status in ('active', 'locked', 'deleted', 'deletion_requested'));

alter table app_user add column last_sign_in_at timestamptz;

-- One TOTP secret per account. The secret is stored encrypted (AES-GCM, key from configuration),
-- because it has to be read back to check codes. last_step blocks replay of a code within its window.
create table user_totp (
    user_id         uuid primary key references app_user (id) on delete cascade,
    secret_cipher   text not null,
    confirmed       boolean not null default false,
    last_step       bigint,
    failed_attempts integer not null default 0,
    locked_until    timestamptz,
    created_at      timestamptz not null,
    confirmed_at    timestamptz
);

-- Single-use recovery codes: only an Argon2id hash is stored.
create table recovery_code (
    id         uuid primary key,
    user_id    uuid not null references app_user (id) on delete cascade,
    code_hash  text not null,
    used_at    timestamptz,
    created_at timestamptz not null
);

create index recovery_code_user on recovery_code (user_id);
