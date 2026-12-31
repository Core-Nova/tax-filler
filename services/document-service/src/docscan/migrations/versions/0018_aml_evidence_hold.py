"""The hold on firm files attached to an anti-money-laundering file (L1-12, ЗМИП чл. 67 and чл. 83,
ал. 4 [verify]): nothing deletes them until compliance-service releases them.

Expand only: two nullable columns on ``firm_file``. ``aml_evidence_at`` is when the file was last
marked ``aml_evidence`` (null for a mark older than this migration), ``aml_released_at`` when
compliance-service released it for deletion; a file with the mark and no release is on hold. The
extra select policy lets the release sweep (``app.sweep = 'aml_released'``) find the firms with a
released file not deleted yet, and nothing else; the forced row-level security of 0004 is unchanged.

Revision ID: 0018
Revises: 0017
"""

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """alter table firm_file
             add column if not exists aml_evidence_at timestamptz,
             add column if not exists aml_released_at timestamptz"""
    )
    op.execute(
        """create index if not exists firm_file_aml_released on firm_file (aml_released_at)
             where aml_released_at is not null"""
    )
    op.execute(
        """create policy firm_file_aml_release_sweep on firm_file for select
             using (aml_released_at is not null
               and current_setting('app.sweep', true) = 'aml_released')"""
    )


def downgrade() -> None:
    # contract: downgrade only; files released and not deleted yet are ordinary evidence again
    op.execute("drop policy if exists firm_file_aml_release_sweep on firm_file")
    op.execute("drop index if exists firm_file_aml_released")
    op.execute(
        """alter table firm_file
             drop column if exists aml_released_at,
             drop column if exists aml_evidence_at"""
    )
