"""When the newest access event applied to a member, client or portal access happened (libs/records
``ProjectionClock``, the same table). A failed event comes back after newer ones were applied; it
then changes nothing. Rows stay when the projected row is deleted, so a late event cannot bring a
removed access back. Ids, a kind and a time only.

Expand only: one new table with the forced row-level security of 0004.

Revision ID: 0017
Revises: 0016
"""

from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """create table if not exists projection_time (
             firm_id uuid not null,
             kind text not null,
             key text not null,
             at timestamptz not null,
             primary key (firm_id, kind, key)
           )"""
    )
    op.execute("alter table projection_time enable row level security")
    op.execute("alter table projection_time force row level security")
    op.execute(
        """create policy projection_time_firm on projection_time
             using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
             with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)"""
    )


def downgrade() -> None:
    # contract: downgrade only; late events overwrite newer ones again, as before
    op.execute("drop table if exists projection_time")
