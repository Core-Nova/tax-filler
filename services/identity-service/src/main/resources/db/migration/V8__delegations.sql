-- Delegation (PV10: N02 invitations, N03 grants). A client invites an accountant by e-mail; the accountant accepts
-- with the code from the mail and a grant is created. Only additive: an older build ignores these tables.

-- An open invitation. The address is kept only as a SHA-256 of its normalized form (trimmed, lower case): enough to
-- check that the accepting account is the invited one, nothing to show or mail later. The code is kept as a SHA-256 too.
create table delegation_invitation (
    id                    uuid primary key,
    client_user_id        uuid not null references app_user (id) on delete cascade,
    accountant_email_hash text not null,
    code_hash             text not null unique,
    scopes                text[] not null,
    tax_years             integer[] not null,
    countries             text[] not null default '{BG}',
    grant_expires_at      timestamptz not null,
    expires_at            timestamptz not null,
    status                text not null check (status in ('open', 'accepted', 'cancelled')),
    created_at            timestamptz not null,
    accepted_at           timestamptz,
    grant_id              uuid
);

create index delegation_invitation_client on delegation_invitation (client_user_id);

-- A grant: the accountant may act for the client within scopes, tax years and countries until expires_at.
create table delegation_grant (
    id                 uuid primary key,
    client_user_id     uuid not null references app_user (id) on delete cascade,
    accountant_user_id uuid not null references app_user (id) on delete cascade,
    scopes             text[] not null,
    tax_years          integer[] not null,
    countries          text[] not null default '{BG}',
    expires_at         timestamptz not null,
    status             text not null check (status in ('active', 'revoked', 'expired')),
    created_at         timestamptz not null,
    revoked_at         timestamptz,
    revoked_by         uuid,
    invitation_id      uuid
);

create index delegation_grant_client on delegation_grant (client_user_id);
create index delegation_grant_accountant on delegation_grant (accountant_user_id);
-- the expiry job and the revoked-grant lookup read only these
create index delegation_grant_active_end on delegation_grant (expires_at) where status = 'active';
create index delegation_grant_ended on delegation_grant (expires_at) where status <> 'active';
