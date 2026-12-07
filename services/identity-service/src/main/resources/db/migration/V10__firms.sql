-- Firm tenancy (AX04): accountancy firms, their members, invitations to join and absences, the active firm of each
-- account (it goes into the access token as `ws`), and grants given to a whole firm. Only additive: an older build
-- ignores the new tables and columns, and every existing grant keeps grantee kind `accountant`.

create table firm (
    id               uuid primary key,
    name             text not null,
    default_language text not null default 'bg' check (default_language in ('bg', 'en')),
    timezone         text not null default 'Europe/Sofia',
    mail_domain      text,
    version          integer not null default 1,
    created_by       uuid not null references app_user (id),
    created_at       timestamptz not null,
    updated_at       timestamptz not null
);

-- One membership per person and firm. roles are firm role keys (catalogue `firmRoles`); handover_to names the
-- membership that took over the work of a deactivated member.
create table membership (
    id             uuid primary key,
    firm_id        uuid not null references firm (id) on delete cascade,
    user_id        uuid not null references app_user (id) on delete cascade,
    roles          text[] not null check (cardinality(roles) > 0),
    status         text not null check (status in ('active', 'inactive')),
    team           text,
    version        integer not null default 1,
    joined_at      timestamptz not null,
    deactivated_at timestamptz,
    handover_to    uuid,
    unique (firm_id, user_id)
);

create index membership_user on membership (user_id) where status = 'active';

-- An invitation to join a firm. As for delegation invitations, the address and the code are kept only as SHA-256.
create table firm_invitation (
    id          uuid primary key,
    firm_id     uuid not null references firm (id) on delete cascade,
    email_hash  text not null,
    code_hash   text not null unique,
    roles       text[] not null check (cardinality(roles) > 0),
    status      text not null check (status in ('open', 'accepted', 'cancelled')),
    expires_at  timestamptz not null,
    created_by  uuid not null,
    created_at  timestamptz not null,
    accepted_by uuid,
    accepted_at timestamptz,
    version     integer not null default 1
);

create index firm_invitation_firm on firm_invitation (firm_id);

-- A member's absence (dates only, no reason or note: that would be personal data).
create table absence (
    id                  uuid primary key,
    firm_id             uuid not null references firm (id) on delete cascade,
    membership_id       uuid not null references membership (id) on delete cascade,
    starts_on           date not null,
    ends_on             date not null check (ends_on >= starts_on),
    cover_membership_id uuid references membership (id) on delete set null,
    version             integer not null default 1,
    created_by          uuid not null,
    created_at          timestamptz not null
);

create index absence_firm on absence (firm_id, starts_on);

alter table app_user add column active_firm_id uuid references firm (id) on delete set null;

-- A grant to a whole firm: any active member with partner, accountant or assistant may use it; accountant_user_id
-- stays the member who accepted it (kept for the audit).
alter table delegation_grant add column grantee_kind text not null default 'accountant'
    check (grantee_kind in ('accountant', 'firm'));
alter table delegation_grant add column firm_id uuid references firm (id) on delete cascade;

create index delegation_grant_firm on delegation_grant (firm_id) where firm_id is not null;
