-- AF57: which client groups of which firm an account is a portal contact of, kept from practice-service's
-- practice.portal.access_changed.v1 (durable filing-practice-portal-access). POST /v1/cases/firm-client opens a case
-- for a client group only when the caller's own account is an active contact of it at that firm. Ids only; one row per
-- portal access (the event's portalAccessId), replaced by a newer event and never by an older one.
create table portal_contact_access (
    portal_access_id uuid primary key,
    firm_id          uuid        not null,
    client_id        uuid        not null,
    account_id       uuid,
    active           boolean     not null,
    occurred_at      timestamptz not null
);

create index portal_contact_access_account on portal_contact_access (account_id, firm_id, client_id) where active;
