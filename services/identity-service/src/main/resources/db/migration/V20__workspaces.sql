-- AC03: workspaces. A workspace is the tenant an accountant works in (A-AX-1: "the workspace is the firm"). Two kinds:
--   firm  an accountancy firm (AX04). Its workspace row has the firm's own id (firm_id = id); the firm keeps its name,
--         settings and members in `firm` and `membership` (firm role keys), nothing of that is copied here.
--   solo  an accountant's own workspace, one per account that is (or was) on the accountant tier (AC02). Its members are
--         in workspace_member; only the owner exists for now (preparer and viewer come with AC members later).
-- Later tables (taxpayer, slot_entitlement, tax_case.workspace_id) reference workspace(id), so both kinds share one id
-- space. Expand only: an older build ignores both tables.

create table workspace (
    id         uuid primary key,
    kind       text not null check (kind in ('solo', 'firm')),
    firm_id    uuid unique references firm (id) on delete cascade,
    -- the workspace's own name; null shows the firm's name (firm) or the owner's accountant display name (solo)
    name       text check (name is null or length(name) between 1 and 120),
    created_by uuid not null references app_user (id),
    created_at timestamptz not null,
    check ((kind = 'firm' and firm_id = id) or (kind = 'solo' and firm_id is null))
);

-- Members of a solo workspace. A firm's members stay in `membership` (A-AX-1 maps owner to partner, preparer to
-- accountant, viewer to read-only).
create table workspace_member (
    workspace_id uuid not null references workspace (id) on delete cascade,
    user_id      uuid not null references app_user (id) on delete cascade,
    -- written as = any, not `role in (...)`: that form is kept for the platform roles' check (RoleMigrationTest)
    role         text not null check (role = any (array['owner', 'preparer', 'viewer'])),
    added_at     timestamptz not null,
    primary key (workspace_id, user_id)
);

-- One own workspace per account.
create unique index workspace_member_one_owned on workspace_member (user_id) where role = 'owner';

-- Backfill: every firm maps to a firm workspace with the same id.
insert into workspace (id, kind, firm_id, name, created_by, created_at)
select f.id, 'firm', f.id, null, f.created_by, f.created_at
  from firm f;

-- Backfill: every accountant-tier account (not deleted) gets its own workspace, with itself as the owner.
with owner as (
    select u.id as user_id, gen_random_uuid() as workspace_id
      from app_user u
     where u.tier = 'accountant' and u.status <> 'deleted'
), created as (
    insert into workspace (id, kind, firm_id, name, created_by, created_at)
    select o.workspace_id, 'solo', null, null, o.user_id, now()
      from owner o
    returning id, created_by
)
insert into workspace_member (workspace_id, user_id, role, added_at)
select c.id, c.created_by, 'owner', now()
  from created c;
