-- Token signing keys (D08). One row per key; the private half is AES-GCM encrypted with the key-encryption key from
-- IDENTITY_SIGNING_KEK (never stored in clear), the public half is the JWK that /oauth2/jwks serves.
--   published: in the JWKS, verifies tokens; a key waiting for its activation time or in its overlap after a newer key took over
--   active:    signs (exactly one)
--   retired:   no longer served; the private half is dropped
create table signing_key (
    kid             text primary key,
    algorithm       text not null,
    state           text not null check (state in ('published', 'active', 'retired')),
    public_jwk      text not null,
    private_key_enc text,
    created_at      timestamptz not null,
    -- a published key that was never active yet becomes active at this time
    activate_at     timestamptz,
    activated_at    timestamptz,
    -- a published key that was active before stops being served at this time
    retire_at       timestamptz,
    retired_at      timestamptz,
    check (state <> 'retired' or private_key_enc is null)
);

-- safety net under the advisory lock: two replicas can never both end with an active key or two pending keys
create unique index signing_key_one_active on signing_key ((1)) where state = 'active';
create unique index signing_key_one_pending on signing_key ((1)) where state = 'published' and activated_at is null;
