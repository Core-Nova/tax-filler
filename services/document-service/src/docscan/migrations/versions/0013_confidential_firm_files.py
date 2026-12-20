"""Confidential firm files (V23, no tipping-off, ЗМИП чл. 80 [verify]): a file the firm marked
confidential, or one attached as evidence to an anti-money-laundering file, never reaches a portal
contact and is left out of the client export.

Expand only: two columns on ``firm_file``. ``confidential`` defaults to false, so every existing
file keeps its visibility; ``confidential_reason`` says why (``firm``: a member marked it, may
unmark it; ``aml_evidence``: attached to an AML file, stays confidential). The forced row-level
security of 0004 is unchanged.

Revision ID: 0013
Revises: 0012
"""

from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """alter table firm_file
             add column if not exists confidential boolean not null default false,
             add column if not exists confidential_reason text
               check (confidential_reason in ('firm', 'aml_evidence')),
             add constraint firm_file_confidential_reason
               check (confidential = (confidential_reason is not null))"""
    )


def downgrade() -> None:
    # every file is visible as its `shared` says again; marked files were also unshared (V23)
    # contract: downgrade only; removes the two columns this migration added
    op.execute(
        """alter table firm_file
             drop constraint if exists firm_file_confidential_reason,
             drop column if exists confidential_reason,
             drop column if exists confidential"""
    )
