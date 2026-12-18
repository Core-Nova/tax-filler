-- AC07: the decisions made through a one-time approval link (identity-service issues the link and, after the mailed
-- code, an approval token for this service only). One row per link: the primary key makes a link decide once, so a
-- replayed or raced decision finds the row and is refused (410). The case's own approval marks (approved_by = the
-- taxpayer) and history are written as for an approval in person; this row says it came through the link.
--   link_id       the link (identity-service's approval_link.id), also the audit actor `link:<id>`
--   case_version  the version the link was bound to (the one approved or declined)
--   decision      approve | decline (a decline sends the return back with the client's reason, sealed in tax_case)
--   amr           how the client proved it was them (`link otp`)
-- Ids and codes only. Rows go with their case. Expand only: an older build ignores the table.

create table link_decision (
    link_id      uuid primary key,
    case_id      uuid not null references tax_case (id) on delete cascade,
    taxpayer_id  uuid not null,
    case_version integer not null,
    decision     text not null check (decision in ('approve', 'decline')),
    amr          text not null,
    decided_at   timestamptz not null default now()
);

create index link_decision_case on link_decision (case_id);
