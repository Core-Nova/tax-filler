"""The document type a member gives a firm file (TX21): a key of the document type registry
(``GET /v1/document-types``), next to the kind that names its folder.

Expand only: one nullable column on ``firm_file``. Without it the type is the sorting rules' guess
(``sort_doc_type``), as before. It decides nothing about where the file is kept; a type the
registry marks as special data (health, offences) decides who may open the file. The forced
row-level security of 0004 is unchanged.

Revision ID: 0016
Revises: 0015
"""

from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """alter table firm_file
             add column if not exists doc_type text
               check (doc_type is null or doc_type ~ '^[a-z][a-z0-9_]{0,63}$')"""
    )


def downgrade() -> None:
    # the chosen types are lost; the rules' guess is shown again
    # contract: downgrade only; removes the column this migration added
    op.execute("alter table firm_file drop column if exists doc_type")
