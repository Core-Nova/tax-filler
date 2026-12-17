-- AC01: the taxpayer, separate from the login. A user is someone who signs in; a taxpayer is someone a return is filed
-- for. Two kinds:
--   self     a person's own taxpayer, one per account. Its id IS the account id (owner_user_id = id), so every token's
--            `sub`, every case's `taxpayer_id` (filing-service) and every document's taxpayer (document-service) already
--            name it: nothing outside this table changes for a personal user.
--   managed  a client an accountant workspace holds (AC06 creates them): owned by the workspace (workspace_id), no
--            account of its own until the client claims it (claimed_by_user_id, AC06). A custodian token (AC05) has the
--            managed taxpayer's id as `sub`.
-- The custodian exchange reads custody from here (JdbcTaxpayerRepository.workspaceOf: managed, not archived, not claimed).
-- Expand only: an older build ignores the table. Ids only, no name or identifier (those stay in filing's sealed details).

create table taxpayer (
    id                 uuid primary key,
    kind               text not null check (kind in ('self', 'managed')),
    owner_user_id      uuid references app_user (id),
    workspace_id       uuid references workspace (id),
    claimed_by_user_id uuid references app_user (id),
    created_at         timestamptz not null default now(),
    archived_at        timestamptz,
    check ((kind = 'self' and owner_user_id = id and workspace_id is null and claimed_by_user_id is null)
        or (kind = 'managed' and owner_user_id is null and workspace_id is not null))
);

-- One own taxpayer per account (the primary key already says so, since its id is the account's; kept for readers).
create unique index taxpayer_one_self on taxpayer (owner_user_id) where kind = 'self';

-- The managed taxpayers of a workspace (AC06 lists them).
create index taxpayer_workspace on taxpayer (workspace_id) where kind = 'managed';

-- Backfill: every account that is not deleted gets its own taxpayer. identity-service cannot see which accounts have
-- cases (filing-service's database), so it gives one to every account; the service creates it on sign-up and, for any
-- account missed, on first use (TaxpayerService.self).
insert into taxpayer (id, kind, owner_user_id, created_at)
select u.id, 'self', u.id, now()
  from app_user u
 where u.status <> 'deleted'
on conflict do nothing;
