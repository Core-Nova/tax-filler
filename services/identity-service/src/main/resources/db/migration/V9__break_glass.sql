-- Break-glass sessions (PV13). A support member asks to read one user's data for a support ticket; a second staff
-- member with the ADMIN role approves or rejects; the requester then opens a single 30-minute read-only token.
-- The ticket is an opaque reference into the support tool and the reason a closed code, so no personal data is kept
-- here beyond the two account ids. Only additive: an older build ignores this table.
create table break_glass_session (
    id           uuid primary key,
    ticket       text not null check (length(ticket) between 1 and 64),
    reason       text not null check (reason in ('user_request', 'incident', 'data_correction', 'legal_request')),
    requested_by uuid not null references app_user (id) on delete cascade,
    target_user  uuid not null references app_user (id) on delete cascade,
    status       text not null check (status in ('pending', 'approved', 'rejected', 'opened')),
    decided_by   uuid,
    created_at   timestamptz not null,
    decided_at   timestamptz,
    opened_at    timestamptz,
    expires_at   timestamptz
);

create index break_glass_session_status on break_glass_session (status, created_at);
