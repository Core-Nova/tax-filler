"""Bank statement import: camt.052 (intraday account report) is another accepted format (AF41).

Widens the ``format`` check of ``bank_statement`` (0008) from ('camt.053', 'mt940') to also allow
'camt.052'. Expand only: no row changes, every existing row stays valid. The row-level security of
0008 is unchanged.

Revision ID: 0014
Revises: 0013
"""

from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """alter table bank_statement
             drop constraint if exists bank_statement_format_check,
             add constraint bank_statement_format_check
               check (format in ('camt.053', 'camt.052', 'mt940'))"""
    )


def downgrade() -> None:
    # contract: downgrade only; camt.052 rows are removed first (they cannot satisfy the old check)
    op.execute("delete from bank_statement where format = 'camt.052'")
    op.execute(
        """alter table bank_statement
             drop constraint if exists bank_statement_format_check,
             add constraint bank_statement_format_check
               check (format in ('camt.053', 'mt940'))"""
    )
