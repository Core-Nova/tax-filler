"""A mark as evidence is provisional until compliance-service confirms that an AML file references
the file (V43): whoever marked it may have died before the reference was made.

Expand only: ``firm_file.aml_unconfirmed``, false by default, so every file marked before this
migration (or by a replica of the previous release) counts as confirmed and stays held. The extra
select policy lets the worker (``app.sweep = 'aml_unconfirmed'``) find the firms with a mark to ask
about, and nothing else.

Revision ID: 0019
Revises: 0018
"""

from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """alter table firm_file
             add column if not exists aml_unconfirmed boolean not null default false"""
    )
    op.execute(
        """create index if not exists firm_file_aml_unconfirmed on firm_file (aml_evidence_at)
             where aml_unconfirmed"""
    )
    op.execute(
        """create policy firm_file_aml_unconfirmed_sweep on firm_file for select
             using (aml_unconfirmed
               and current_setting('app.sweep', true) = 'aml_unconfirmed')"""
    )


def downgrade() -> None:
    # contract: downgrade only; every mark counts as confirmed again and stays held
    op.execute("drop policy if exists firm_file_aml_unconfirmed_sweep on firm_file")
    op.execute("drop index if exists firm_file_aml_unconfirmed")
    op.execute("alter table firm_file drop column if exists aml_unconfirmed")
