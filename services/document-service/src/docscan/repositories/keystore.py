"""Repository of ``taxpayer_data_key`` (AC09, revision 0006): the wrapped data keys of the
taxpayers whose documents this service holds, and the tombstones of shredded ones."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from docscan.models.envelope import WrappedKey
from docscan.repositories.db import Database


@dataclass(frozen=True)
class StoredKey:
    """A row: the wrapped key, or ``key`` None once it was shredded (``shredded_at`` set)."""

    taxpayer_id: str
    key: WrappedKey | None
    shredded_at: datetime | None


class KeyStore:
    def __init__(self, db: Database):
        self.db = db

    def find(self, taxpayer_id: str) -> StoredKey | None:
        with self.db.pool.connection() as c:
            row = c.execute(
                "select taxpayer_id, kek_id, wrapped_key, shredded_at from taxpayer_data_key "
                "where taxpayer_id = %s",
                (taxpayer_id,),
            ).fetchone()
        if row is None:
            return None
        key = WrappedKey(row["kek_id"], row["wrapped_key"]) if row["kek_id"] else None
        return StoredKey(row["taxpayer_id"], key, row["shredded_at"])

    def insert_if_absent(self, taxpayer_id: str, key: WrappedKey) -> bool:
        """The first key of the taxpayer, in its own transaction; False when one (or a tombstone)
        is already there."""
        with self.db.pool.connection() as c:
            return (
                c.execute(
                    "insert into taxpayer_data_key (taxpayer_id, kek_id, wrapped_key) "
                    "values (%s, %s, %s) on conflict (taxpayer_id) do nothing",
                    (taxpayer_id, key.kek_id, key.wrapped),
                ).rowcount
                == 1
            )

    def shred(self, taxpayer_id: str) -> bool:
        """Destroys the wrapped key and leaves a tombstone (also without a key before). True
        when a key was destroyed now."""
        with self.db.pool.connection() as c:
            destroyed = c.execute(
                "update taxpayer_data_key set kek_id = null, wrapped_key = null, "
                "shredded_at = now() where taxpayer_id = %s and wrapped_key is not null",
                (taxpayer_id,),
            ).rowcount
            c.execute(
                "insert into taxpayer_data_key (taxpayer_id, shredded_at) values (%s, now()) "
                "on conflict (taxpayer_id) do nothing",
                (taxpayer_id,),
            )
        return destroyed == 1

    def wrapped_with_other_kek(self, active_kek_id: str, limit: int) -> list[StoredKey]:
        with self.db.pool.connection() as c:
            rows = c.execute(
                "select taxpayer_id, kek_id, wrapped_key from taxpayer_data_key "
                "where kek_id is not null and kek_id <> %s order by taxpayer_id limit %s",
                (active_kek_id, limit),
            ).fetchall()
        return [
            StoredKey(r["taxpayer_id"], WrappedKey(r["kek_id"], r["wrapped_key"]), None)
            for r in rows
        ]

    def rewrap(self, taxpayer_id: str, old: WrappedKey, new: WrappedKey) -> bool:
        """Compare-and-set: False when the wrap changed meanwhile (or the key was shredded)."""
        with self.db.pool.connection() as c:
            return (
                c.execute(
                    "update taxpayer_data_key set kek_id = %s, wrapped_key = %s, "
                    "rewrapped_at = now() where taxpayer_id = %s and kek_id = %s "
                    "and wrapped_key = %s",
                    (new.kek_id, new.wrapped, taxpayer_id, old.kek_id, old.wrapped),
                ).rowcount
                == 1
            )

    def count_by_kek(self) -> dict[str, int]:
        with self.db.pool.connection() as c:
            rows = c.execute(
                "select kek_id, count(*) as n from taxpayer_data_key where kek_id is not null "
                "group by kek_id"
            ).fetchall()
        return {r["kek_id"]: r["n"] for r in rows}
