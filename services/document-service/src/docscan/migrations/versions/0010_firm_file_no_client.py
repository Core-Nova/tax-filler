"""Firm files without a client (AF14a): a file that arrived by e-mail from a sender nobody has
matched to a client group waits in ``to_sort`` with no client until a person files it.

Expand only: ``firm_file.client_id`` may be null. Every query already filters by ``firm_id``
first and the forced row-level security of 0004 is unchanged; a null client never matches a
restricted client's projection or a portal access, so such a file is visible to the firm's
members and to nobody else.

Revision ID: 0010
Revises: 0009
"""

from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("alter table firm_file alter column client_id drop not null")


def downgrade() -> None:
    # files with no client must be given one first: the downgrade refuses until none is left
    op.execute("alter table firm_file alter column client_id set not null")
