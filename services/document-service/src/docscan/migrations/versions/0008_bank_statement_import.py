"""Bank statement import (AF41, flag ``firm.bank_import``).

``bank_statement``: the normalised statement of a firm file of kind bank_statements, one row per
file (camt.053 or MT940, parsed and reconciled at ``complete``). The whole model is one JSONB
document (``statement``: format, parser version, statements with transactions, amounts as decimal
strings); ``iban``, ``currency``, ``period_from``, ``period_to`` and ``transactions`` are kept as
columns for later matching and listing. Forced row-level security on ``firm_id`` like every firm
table (0004). Expand only: a new table, nothing existing is read or dropped.

Revision ID: 0008
Revises: 0007
"""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

TABLE = """
create table bank_statement (
    firm_id       uuid not null,
    file_id       uuid not null references firm_file (id) on delete cascade,
    format        text not null check (format in ('camt.053', 'mt940')),
    parser_version text not null,
    iban          text not null,
    currency      text not null,
    period_from   date not null,
    period_to     date not null,
    transactions  integer not null check (transactions >= 0),
    statement     jsonb not null,
    imported_at   timestamptz not null default now(),
    primary key (file_id)
);
create index bank_statement_firm on bank_statement (firm_id, iban, period_from);
"""

POLICY = """
alter table bank_statement enable row level security;
alter table bank_statement force row level security;
create policy bank_statement_firm on bank_statement
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
"""


def upgrade() -> None:
    op.execute(TABLE)
    op.execute(POLICY)
