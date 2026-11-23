-- Password reset requests that were let through, for the per-address and per-IP limits.
-- key_hash is a SHA-256 of the typed address or the client address: no address is stored.
create table rate_limit_hit (
    scope    text not null,
    key_hash text not null,
    hit_at   timestamptz not null
);

create index rate_limit_hit_lookup on rate_limit_hit (scope, key_hash, hit_at);
