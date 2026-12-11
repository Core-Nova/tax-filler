-- Coarse sign-in devices an account has used, for the "new sign-in" notice (U07).
-- device_hash is a SHA-256 of the account id and the coarse "Browser on System" label: no User-Agent, address or IP is stored.
create table known_device (
    user_id     uuid        not null,
    device_hash text        not null,
    first_seen  timestamptz not null,
    primary key (user_id, device_hash)
);
