"""Firm document sorting (AF12, flag ``firm.document_sorting``).

``firm_file`` gets what the template rules found, as nullable columns: the best guess of the
document type
(``sort_doc_type``), its confidence, the version of the rules that decided, who decided
(``sort_by``: ``rules`` or
``person``), why a file was left to a person (``sort_reason``) and the few fields filing needs
(``sort_fields``: number, date, issuer ЕИК, period, amount; never the text of the document).

``sort_example``: a person's correction as a labelled example, ids and codes only (the file, the
kind chosen, the
guess that was wrong). ``sort_keyword``: a phrase a firm taught for a kind (a firm-level keyword
rule: no model, one
more weighted keyword); the person types the phrase, so it is rejected when it holds a long number.
Both have forced row-level security on ``firm_id`` like every firm table (0004).

Expand only: nullable columns and new tables, nothing is read or dropped that the previous release
uses.

Revision ID: 0007
Revises: 0006
"""

from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

TABLES = """
alter table firm_file
    add column sort_doc_type     text,
    add column sort_confidence   real check (sort_confidence is null or sort_confidence between 0
    and 1),
    add column sort_rules_version text,
    add column sort_by           text check (sort_by is null or sort_by in ('rules', 'person')),
    add column sort_reason       text,
    add column sort_fields       jsonb;
create index firm_file_to_sort on firm_file (firm_id, created_at desc, id desc) where status =
'to_sort';

create table sort_example (
    id            uuid primary key,
    firm_id       uuid not null,
    file_id       uuid not null,
    kind          text not null,
    guessed_type  text,
    guessed_reason text,
    rules_version text,
    labelled_by   text not null,
    created_at    timestamptz not null default now()
);
create index sort_example_firm on sort_example (firm_id, created_at desc);

create table sort_keyword (
    id          uuid primary key,
    firm_id     uuid not null,
    kind        text not null,
    keyword     text not null check (length(keyword) between 3 and 60),
    weight      real not null check (weight > 0 and weight <= 5),
    example_id  uuid,
    created_by  text not null,
    created_at  timestamptz not null default now(),
    unique (firm_id, kind, keyword)
);
"""


def row_level_security(table: str) -> str:
    """Same policy as migration 0004: no firm bound, no rows."""
    return f"""
alter table {table} enable row level security;
alter table {table} force row level security;
create policy {table}_firm on {table}
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
"""


def upgrade() -> None:
    op.execute(TABLES)
    for table in ("sort_example", "sort_keyword"):
        op.execute(row_level_security(table))
