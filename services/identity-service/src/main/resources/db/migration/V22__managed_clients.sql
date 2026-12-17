-- AC06: managed clients of an accountant workspace and the claim by sign-up.
--
-- A managed taxpayer (table `taxpayer`, kind `managed`, V21) is a client a workspace works for without an account of
-- their own. What the accountant knows about them lives here, apart from the ids-only `taxpayer` table:
--   display_name_cipher  the accountant's label for the client (AES-GCM, SecretCipher), shown only in the workspace list
--   email_cipher         the contact address (AES-GCM), only to send the claim link; dropped when the client claims
--   email_hash           SHA-256 of the trimmed lower-case address, to match the person who signs up with the link
--   invited_at           the last time a claim link was sent
--   claimed_at           when the client signed up with the link: the taxpayer row then became their own (`self`, its
--                        id the new account's id), so the workspace keeps only its label and works under a grant
-- The row goes with its taxpayer (a claimed client who deletes their account) and with its workspace (the owner's
-- erasure is refused while the workspace still holds clients that were never claimed; see AccountDeletionService).
-- Expand only: an older build ignores both tables.

create table managed_client (
    taxpayer_id         uuid primary key references taxpayer (id) on delete cascade,
    workspace_id        uuid not null references workspace (id) on delete cascade,
    display_name_cipher text not null,
    email_cipher        text,
    email_hash          text,
    created_by          uuid not null references app_user (id),
    created_at          timestamptz not null default now(),
    invited_at          timestamptz,
    claimed_at          timestamptz
);

create index managed_client_workspace on managed_client (workspace_id, created_at);

-- A claim link (AC06): one-time code sent to the contact address; only hashes are stored, as for every invitation.
create table client_claim (
    id          uuid primary key,
    taxpayer_id uuid not null references taxpayer (id) on delete cascade,
    email_hash  text not null,
    code_hash   text not null unique,
    status      text not null check (status in ('open', 'used', 'cancelled')),
    expires_at  timestamptz not null,
    created_by  uuid not null references app_user (id),
    created_at  timestamptz not null default now(),
    used_at     timestamptz
);

create index client_claim_open on client_claim (taxpayer_id) where status = 'open';
