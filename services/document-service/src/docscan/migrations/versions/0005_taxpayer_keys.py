"""Every document keyed by its taxpayer (AC01).

A taxpayer (identity-service, table ``taxpayer``) is someone a return is filed for, separate from
the login. A person's own taxpayer has the person's account id, so ``owner_id`` (the token's
``sub`` at upload) already names it and the backfill copies it. A managed taxpayer (AC06) is the
``sub`` of a custodian token; its documents also carry ``workspace_id``, the custodian workspace
(the token's ``ws``), written only with flag ``accountant.taxpayer_access`` on.

Expand step of expand-then-contract: ``taxpayer_id`` is nullable now, backfilled, and filled on
insert by a trigger from ``owner_id`` (so a pod of the previous release, which inserts without it,
still writes it); it becomes NOT NULL one release later
(``services/document-service/db/next-release/document_taxpayer_not_null.sql``).

Revision ID: 0005
Revises: 0004
"""

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("alter table document add column taxpayer_id text, add column workspace_id text")
    op.execute("update document set taxpayer_id = owner_id where taxpayer_id is null")
    op.execute("create index document_taxpayer_case_idx on document (taxpayer_id, case_id)")
    op.execute(
        """
        create function document_fill_taxpayer() returns trigger
            language plpgsql as
        $$
        begin
            if new.taxpayer_id is null then
                new.taxpayer_id := new.owner_id;
            end if;
            return new;
        end
        $$
        """
    )
    op.execute(
        """
        create trigger document_fill_taxpayer
            before insert on document
            for each row
        execute function document_fill_taxpayer()
        """
    )
