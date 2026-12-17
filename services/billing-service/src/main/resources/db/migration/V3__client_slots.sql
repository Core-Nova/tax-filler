-- billing-service (AC08): the client slots of an accountant workspace. A workspace buys a number of slots per season
-- (season = tax year); a client (the taxpayer a case belongs to) takes one slot for the season with their first case
-- there. Both tables belong to a workspace (a firm's workspace has the firm's id), with forced row-level security on
-- workspace_id through the same setting the firm tables use (app.firm_id, bound by FirmScope: the workspace id).

-- What the workspace may use in a season. A workspace without a row has no slots (limit 0). Set by staff only.
create table slot_entitlement (
    workspace_id uuid not null,
    season       integer not null check (season between 2000 and 2100),
    count        integer not null check (count >= 0),
    updated_by   text not null,
    updated_at   timestamptz not null,
    primary key (workspace_id, season)
);

-- One row per case of a workspace's client in a season, written from filing's case events (never an amount, a name or
-- an identifier of the person). The slot of a client is in use while at least one of their cases in the season has no
-- freed_at, so a second case, a correction or another country takes no second slot. freed_at is set when a case is
-- deleted before it was prepared (prepared_at stays null); a prepared case keeps its slot for good. A case's row is
-- written by whichever of case.created, case.prepared, case.deleted arrives first (they may arrive in any order).
create table slot_use (
    case_id      uuid primary key,
    workspace_id uuid not null,
    season       integer not null,
    taxpayer_id  uuid not null,
    taken_at     timestamptz not null,
    prepared_at  timestamptz,
    freed_at     timestamptz
);
create index slot_use_live on slot_use (workspace_id, season, taxpayer_id) where freed_at is null;

alter table slot_entitlement enable row level security;
alter table slot_entitlement force row level security;
create policy slot_entitlement_workspace on slot_entitlement
    using (workspace_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (workspace_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table slot_use enable row level security;
alter table slot_use force row level security;
create policy slot_use_workspace on slot_use
    using (workspace_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (workspace_id = nullif(current_setting('app.firm_id', true), '')::uuid);
