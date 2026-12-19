-- AF21: one phone number per account, for SMS and Viber notices, verified with a code sent by SMS.
--
-- account_phone       the account's number (E.164), sealed with the SecretCipher (AES-256-GCM, `kid:` prefix under
--                     IDENTITY_MFA_KEYS, like managed clients' addresses); `verified_at` is null until the code is confirmed,
--                     and a change of number makes it null again. Only a verified number is ever given to notification-service.
-- phone_verification  one code sent for a number: the keyed hash (HMAC-SHA256) of the number for the per-number throttle and
--                     of the code (bound to the row id) for the check; never the number or the code. Single use, a few
--                     attempts, a short lifetime; a newer code ends the older one. Purged two days after it was made.
-- Both go with the account (on delete cascade, and AccountErasureRepository.DEPENDENT_TABLES). Expand only.
create table account_phone (
    user_id      uuid primary key references app_user (id) on delete cascade,
    phone_cipher text not null,
    verified_at  timestamptz,
    created_at   timestamptz not null,
    updated_at   timestamptz not null
);

create table phone_verification (
    id          uuid primary key,
    user_id     uuid not null references app_user (id) on delete cascade,
    phone_index text not null,
    code_hash   text not null,
    attempts    integer not null default 0,
    created_at  timestamptz not null,
    expires_at  timestamptz not null,
    used_at     timestamptz,
    ended_at    timestamptz
);

create index phone_verification_user on phone_verification (user_id, created_at);
create index phone_verification_number on phone_verification (phone_index, created_at);
