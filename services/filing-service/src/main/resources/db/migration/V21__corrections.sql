-- PV20: corrective returns and the record that a return was filed.
--
-- A corrective return is a new case of the same taxpayer and tax year (kind 'corrective') linked to the filed case it
-- corrects (original_case_id) at that case's frozen version (original_version). Existing rows are originals.
-- filed_by / filed_at: who marked the return filed (the taxpayer in person; ids only) and when.
alter table tax_case
    add column kind             text not null default 'original' check (kind in ('original', 'corrective')),
    add column original_case_id uuid references tax_case (id) on delete cascade,
    add column original_version integer,
    add column filed_by         uuid,
    add column filed_at         timestamptz,
    add constraint tax_case_correction_link check (
        (kind = 'original' and original_case_id is null and original_version is null)
        or (kind = 'corrective' and original_case_id is not null and original_version is not null)
    ),
    add constraint tax_case_filed_mark check ((filed_by is null) = (filed_at is null));

-- One original per taxpayer and year, as before; corrections of the same year sit beside it.
create unique index tax_case_one_original on tax_case (taxpayer_id, tax_year) where kind = 'original';

-- contract: the old constraint unique (taxpayer_id, tax_year) is replaced by the partial index above, which keeps the
-- same rule for originals (every existing row). The previous release reads nothing new; its only use of the old
-- constraint is the conflict target of "insert ... on conflict (taxpayer_id, tax_year) do nothing" when a taxpayer
-- opens a new year, which needs a non-partial index: during a rolling update an old pod answers that call with 500
-- until it is replaced (no data is written or lost; the client retries). Accepted for PV20, see filing SKILL.md.
alter table tax_case drop constraint tax_case_taxpayer_id_tax_year_key;

-- At most one open correction (not filed, closed or abandoned) of a filed case at a time; the service checks first
-- and answers 409 correction_already_open, this is the backstop for two requests at once.
create unique index tax_case_one_open_correction on tax_case (original_case_id)
    where kind = 'corrective' and status not in ('filed', 'closed', 'abandoned');

create index tax_case_corrections on tax_case (original_case_id) where original_case_id is not null;

-- correction_started: the first entry of a corrective case (subject = the id of the case it corrects; new = that
-- case's id and version, no values).
alter table case_history drop constraint if exists case_history_kind_check;
alter table case_history add constraint case_history_kind_check
    check (kind in ('answer_set', 'answer_cleared', 'answer_obsoleted', 'details_changed', 'document_confirmed',
                    'document_removed', 'status_changed', 'computation_stored', 'document_requested',
                    'document_request_cancelled', 'document_request_item_dismissed', 'version_restored',
                    'correction_started'));
