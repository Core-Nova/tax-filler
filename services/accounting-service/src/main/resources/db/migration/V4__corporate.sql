-- accounting-service (TX13, TX19): the yearly company tax of a client company as a stored working paper. Same pattern as
-- V1: every table is firm-owned with forced row-level security. V3 belongs to the bookkeeping of the same service.

-- One tax year of a company, like vat_period: who checked, approved, closed and filed, and what a person entered for the
-- year (statements, adjustments, assets, losses, open differences, tax on expenses, advances paid).
create table corporate_year (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    tax_year   integer not null check (tax_year between 2000 and 2100),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('open','checked','approved','closed','filed')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    unique (firm_id, entity_id, tax_year)
);
create index corporate_year_entity on corporate_year (firm_id, entity_id);
create index corporate_year_client on corporate_year (firm_id, client_id);

-- What the year was last computed to: tax-engine's answer, replaced by the next computation.
create table corporate_result (
    year_id uuid primary key references corporate_year (id) on delete cascade,
    firm_id uuid not null,
    result  jsonb not null
);

-- What a year was closed with. `content` is the JSON of what was entered and what it was computed to, kept as text
-- because `checksum` is the SHA-256 of exactly this text. One row per close, never changed; a reopened year keeps them.
create table corporate_snapshot (
    id            uuid primary key,
    firm_id       uuid not null,
    year_id       uuid not null references corporate_year (id) on delete cascade,
    revision      integer not null check (revision >= 1),
    pack_version  text not null,
    pack_checksum text not null,
    currency      text not null,
    content       text not null,
    checksum      text not null,
    closed_at     timestamptz not null,
    closed_by     text not null,
    unique (firm_id, year_id, revision)
);

-- RecordsSchema.rowLevelSecurity for every firm-owned table.
alter table corporate_year enable row level security;
alter table corporate_year force row level security;
create policy corporate_year_firm on corporate_year
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table corporate_result enable row level security;
alter table corporate_result force row level security;
create policy corporate_result_firm on corporate_result
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table corporate_snapshot enable row level security;
alter table corporate_snapshot force row level security;
create policy corporate_snapshot_firm on corporate_snapshot
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
