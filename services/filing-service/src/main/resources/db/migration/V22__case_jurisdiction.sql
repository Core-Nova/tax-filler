-- CY09: a case is pinned to its jurisdiction (country, tax year, pack version) and may later belong to a workspace.
--
-- country      ISO 3166-1 alpha-2. Every existing case is Bulgarian (backfill BG). The default stays for one release so a
--              pod of the previous release, which inserts without it, still writes a valid row; drop it after that.
-- pack_version The rule pack version the case was opened with (the registry's served version, GET /v1/jurisdictions).
--              Backfill: rule_pack_version, the version the engine last answered the case with (QX04), which is the
--              closest record of what the case used. A case without one stays null and is pinned by its next interview
--              step to the version then in force (CaseRepository, documented in SKILL.md). rule_pack_version keeps its
--              QX04 meaning (the version the engine last served) and is not dropped.
-- workspace_id Null for a personal case. The seam for accountant workspaces (AC03): set when a workspace creates a case for
--              a managed taxpayer; nothing writes it yet.
-- kind         Exists since PV20 (V21: original / corrective, backfilled original).
alter table tax_case
    add column country      text not null default 'BG' check (country ~ '^[A-Z]{2}$'),
    add column pack_version text,
    add column workspace_id uuid;

update tax_case set pack_version = rule_pack_version where pack_version is null and rule_pack_version is not null;

-- The currency is the pack's (CY06), checked by the application against the registry when the case is opened. The BGN/EUR
-- by tax year rule was Bulgarian law in a generic table; only the ISO 4217 shape stays in the database.
do $$
declare
    c record;
begin
    for c in
        select conname from pg_constraint
         where conrelid = 'tax_case'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%currency%'
    loop
        execute format('alter table tax_case drop constraint %I', c.conname);
    end loop;
end
$$;

alter table tax_case add constraint tax_case_currency_iso check (currency ~ '^[A-Z]{3}$');

-- One original per taxpayer, country and tax year. Corrections are not in it: PV20 allows several corrections of a year
-- one after the other (one open at a time, tax_case_one_open_correction), so (taxpayer, country, year, kind) cannot be
-- unique for kind 'corrective'.
-- Expand: the PV20 index tax_case_one_original (taxpayer, year) is kept for one release, because the previous release
-- names it as the conflict target of its insert. While both exist a taxpayer has one original per year whatever the
-- country, which is all that can happen with Bulgaria alone. Dropping it is the contract step of the next release.
create unique index tax_case_one_original_per_jurisdiction on tax_case (taxpayer_id, country, tax_year) where kind = 'original';

create index tax_case_workspace on tax_case (workspace_id) where workspace_id is not null;
