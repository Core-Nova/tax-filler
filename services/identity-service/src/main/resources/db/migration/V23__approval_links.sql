-- AC07: client approval by one-time link for managed clients (flag accountant.client_approval_link).
--
-- A workspace member who prepared a managed client's return mails the client a link to approve it. The client has no
-- account, so the link is the first proof (the mailbox) and a code mailed to the same address when the page opens is the
-- second (amr `link` + `otp`). identity-service keeps the link because it holds the contact address (managed_client) and
-- signs tokens; filing-service records the decision (its own table link_decision) and checks the binding again.
--
--   token_hash        SHA-256 of the 32 random bytes of the link (the id travels with them in the token, so the lookup
--                     is by id and the hash is compared in constant time); the token itself is never stored or logged
--   case_id, case_version, preparation_id
--                     the one preparation the link is bound to: filing-service refuses the decision when the case moved
--                     on (any data change bumps the version), so a changed preparation invalidates the link
--   status            open -> used (the code was right; the approval token was issued once), revoked (a newer link for
--                     the same case, or the member withdrew it), locked (too many wrong codes); expiry is expires_at
--   code_hash         SHA-256 of the current 6-digit code; code_expires_at, code_sent_at, codes_sent, code_failures
--                     limit sending (one a minute, five per link) and guessing (five wrong codes lock the link)
-- Ids, hashes and times only: no address, name or amount. Rows go with the taxpayer.
-- Expand only: an older build ignores the table.

create table approval_link (
    id              uuid primary key,
    taxpayer_id     uuid not null references taxpayer (id) on delete cascade,
    workspace_id    uuid not null references workspace (id) on delete cascade,
    case_id         uuid not null,
    case_version    integer not null check (case_version >= 0),
    preparation_id  uuid,
    token_hash      text not null,
    status          text not null check (status in ('open', 'used', 'revoked', 'locked')),
    expires_at      timestamptz not null,
    created_by      uuid not null references app_user (id),
    created_at      timestamptz not null default now(),
    code_hash       text,
    code_expires_at timestamptz,
    code_sent_at    timestamptz,
    codes_sent      integer not null default 0,
    code_failures   integer not null default 0,
    used_at         timestamptz
);

create index approval_link_case_open on approval_link (case_id) where status = 'open';
create index approval_link_taxpayer on approval_link (taxpayer_id, created_at);
