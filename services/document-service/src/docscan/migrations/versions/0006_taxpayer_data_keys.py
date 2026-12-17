"""Per-taxpayer data keys (AC09).

``taxpayer_data_key``: one data key (DEK) per taxpayer, stored only wrapped by a key-encryption key
(KEK) of ``DOCUMENT_DATA_KEKS``; the taxpayer's originals and page images are sealed with it. This
service keeps the wrapped keys of the taxpayers whose documents it holds (filing-service keeps its
own; no service reads another's database). ``kek_id``/``wrapped_key`` are null once the key is
shredded (account erasure): the row stays as a tombstone with ``shredded_at``, so no new key is
made for the taxpayer later and the time is on record.

``document.object_key_id``: ``dek:1`` when the document's objects are sealed with its taxpayer's
DEK (written by uploads made with flag ``privacy.taxpayer_keys`` on, which also put them under
``taxpayers/<taxpayer id>/``); null for plain objects, every document before AC09 included.

Expand only: a new table and a nullable column. A pod of the previous release cannot open sealed
objects, so the flag is switched on only after the rollout is complete.

Revision ID: 0006
Revises: 0005
"""

from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        create table taxpayer_data_key (
            taxpayer_id  text primary key,
            kek_id       text,
            wrapped_key  text,
            created_at   timestamptz not null default now(),
            rewrapped_at timestamptz,
            shredded_at  timestamptz,
            constraint taxpayer_data_key_wrapped check ((kek_id is null) = (wrapped_key is null)),
            constraint taxpayer_data_key_shredded
                check ((shredded_at is null) = (wrapped_key is not null))
        )
        """
    )
    op.execute(
        "create index taxpayer_data_key_kek on taxpayer_data_key (kek_id) where kek_id is not null"
    )
    op.execute("alter table document add column object_key_id text")
