-- Portal contacts: invitations to a firm's client portal, and which portal accesses practice-service says are active
-- (from practice.portal.access_changed.v1). An account gets a contact token (`ws`, `ws_roles: [contact]`) only with both:
-- an invitation it accepted itself and an active access linked to it. Only additive: an older build ignores both tables.

-- As for firm_invitation, the address and the code are kept only as SHA-256. portal_access_id is practice-service's id.
create table contact_invitation (
    id               uuid primary key,
    firm_id          uuid not null references firm (id) on delete cascade,
    portal_access_id uuid not null,
    email_hash       text not null,
    code_hash        text not null unique,
    status           text not null check (status in ('open', 'accepted', 'cancelled')),
    expires_at       timestamptz not null,
    created_by       uuid not null,
    created_at       timestamptz not null,
    accepted_by      uuid,
    accepted_at      timestamptz
);

create index contact_invitation_access on contact_invitation (firm_id, portal_access_id);

-- The last known state of each portal access; changed_at is the event's time, so a late redelivery changes nothing.
create table portal_contact (
    firm_id          uuid not null,
    portal_access_id uuid not null,
    account_id       uuid,
    active           boolean not null,
    changed_at       timestamptz not null,
    primary key (firm_id, portal_access_id)
);

create index portal_contact_account on portal_contact (account_id) where active;
