-- Sessions and refresh tokens in the database (D08): Spring Authorization Server's standard JDBC schema
-- (oauth2-authorization-schema.sql, blob columns as text for PostgreSQL, timestamps with time zone so that
-- replicas in other time zones read the same instants), plus identity's own session index and the rotated refresh tokens.
create table oauth2_authorization (
    id                            varchar(100) primary key,
    registered_client_id          varchar(100) not null,
    principal_name                varchar(200) not null,
    authorization_grant_type      varchar(100) not null,
    authorized_scopes             varchar(1000),
    attributes                    text,
    state                         varchar(500),
    authorization_code_value      text,
    authorization_code_issued_at  timestamptz,
    authorization_code_expires_at timestamptz,
    authorization_code_metadata   text,
    access_token_value            text,
    access_token_issued_at        timestamptz,
    access_token_expires_at       timestamptz,
    access_token_metadata         text,
    access_token_type             varchar(100),
    access_token_scopes           varchar(1000),
    oidc_id_token_value           text,
    oidc_id_token_issued_at       timestamptz,
    oidc_id_token_expires_at      timestamptz,
    oidc_id_token_metadata        text,
    refresh_token_value           text,
    refresh_token_issued_at       timestamptz,
    refresh_token_expires_at      timestamptz,
    refresh_token_metadata        text,
    user_code_value               text,
    user_code_issued_at           timestamptz,
    user_code_expires_at          timestamptz,
    user_code_metadata            text,
    device_code_value             text,
    device_code_issued_at         timestamptz,
    device_code_expires_at        timestamptz,
    device_code_metadata          text
);

create index oauth2_authorization_principal on oauth2_authorization (principal_name);
-- token lookups compare whole values; hash indexes have no size limit (a JWT is longer than a btree entry may be)
create index oauth2_authorization_state on oauth2_authorization using hash (state);
create index oauth2_authorization_code on oauth2_authorization using hash (authorization_code_value);
create index oauth2_authorization_access on oauth2_authorization using hash (access_token_value);
create index oauth2_authorization_refresh on oauth2_authorization using hash (refresh_token_value);

-- what the own-sessions and admin endpoints list (D11): one row per signed-in client of a person
create table authorization_session (
    authorization_id varchar(100) primary key references oauth2_authorization (id) on delete cascade,
    created_at       timestamptz not null,
    last_seen_at     timestamptz not null,
    -- coarse "Browser on System" label, never an address
    device           text
);

-- refresh tokens that were rotated away (D10, reuse detection): only a SHA-256 of the value, gone with its authorization
create table retired_refresh_token (
    token_hash       text primary key,
    authorization_id varchar(100) not null references oauth2_authorization (id) on delete cascade,
    retired_at       timestamptz not null,
    expires_at       timestamptz not null
);

create index retired_refresh_token_authorization on retired_refresh_token (authorization_id);
create index retired_refresh_token_expiry on retired_refresh_token (expires_at);
