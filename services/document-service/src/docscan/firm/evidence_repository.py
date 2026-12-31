"""AML evidence in PostgreSQL (L1-12): the end of a hold, the release for deletion and the deletion
of a released file. Same firm binding as the files (``FirmDatabase``). A file marked again after the
moment a release speaks of is the evidence of another AML file: such a release changes nothing. The
answer to a question about a provisional mark counts for that very mark only."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import datetime
from typing import Any

from psycopg import sql

from .model import AML_EVIDENCE, MARKED, Activity
from .repository import FirmDatabase, add_activity
from .scope_erasure_repository import firm_is_gone

SWEEP = "aml_released"
UNCONFIRMED_SWEEP = "aml_unconfirmed"
END_HOLD = sql.SQL(
    """update firm_file set confidential_reason = {}, aml_evidence_at = null,
           aml_released_at = null, aml_unconfirmed = false, version = version + 1,
           updated_at = now()
       where firm_id = %s and id = %s and erased_at is null and confidential_reason = {} and """
).format(sql.Literal(MARKED), sql.Literal(AML_EVIDENCE))
OLDER_MARK = sql.SQL("(aml_evidence_at is null or aml_evidence_at <= %s)")
THAT_MARK = sql.SQL("aml_unconfirmed and aml_released_at is null and aml_evidence_at = %s")


class EvidenceRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    def find(self, firm_id: str, file_id: uuid.UUID) -> dict[str, Any] | None:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from firm_file where firm_id = %s and id = %s and erased_at is null",
                (firm_id, file_id),
            ).fetchone()

    def firm_is_gone(self, firm_id: str) -> bool:
        """V48: the firm was deleted; what is left of it is kept for the AML period alone."""
        with self.fdb.bound(firm_id) as c:
            return firm_is_gone(c, firm_id)

    def end_hold(self, firm_id: str, file_id: uuid.UUID, marked_by: datetime, actor: str) -> bool:
        """The file stays, as one a member marked confidential (who may then unmark it)."""
        return self._end_hold((firm_id, file_id, marked_by), OLDER_MARK, actor)

    def end_provisional_hold(
        self, firm_id: str, file_id: uuid.UUID, marked_at: datetime, actor: str
    ) -> bool:
        """The same when no AML file references the file, for the mark of ``marked_at`` only."""
        return self._end_hold((firm_id, file_id, marked_at), THAT_MARK, actor)

    def _end_hold(
        self, target: tuple[str, uuid.UUID, datetime], which: sql.SQL, actor: str
    ) -> bool:
        firm_id, file_id, _ = target
        with self.fdb.bound(firm_id) as c:
            changed = c.execute(END_HOLD + which, target).rowcount
            if changed and not firm_is_gone(c, firm_id):  # V48: no history of a deleted firm
                line = Activity(actor, "system", changes=("confidential",))
                add_activity(c, firm_id, file_id, line)
        return bool(changed)

    def confirm(self, firm_id: str, file_id: uuid.UUID, marked_at: datetime) -> bool:
        """An AML file references the file: the mark of ``marked_at`` is no longer provisional."""
        with self.fdb.bound(firm_id) as c:
            return bool(
                c.execute(
                    sql.SQL("update firm_file set aml_unconfirmed = false "
                            "where firm_id = %s and id = %s and ") + THAT_MARK,
                    (firm_id, file_id, marked_at),
                ).rowcount
            )  # fmt: skip

    def doubt(self, firm_id: str, file_id: uuid.UUID) -> bool:
        """Evidence stays held and is asked about again."""
        with self.fdb.bound(firm_id) as c:
            return bool(
                c.execute(
                    "update firm_file set aml_unconfirmed = true where firm_id = %s and id = %s "
                    "and confidential_reason = %s and aml_evidence_at is not null "
                    "and aml_released_at is null",
                    (firm_id, file_id, AML_EVIDENCE),
                ).rowcount
            )

    def release(self, firm_id: str, file_id: uuid.UUID, marked_by: datetime) -> bool:
        """Marks evidence as free to be deleted; False when it was marked after ``marked_by``."""
        with self.fdb.bound(firm_id) as c:
            return bool(
                c.execute(
                    """update firm_file set aml_released_at = coalesce(aml_released_at, now())
                       where firm_id = %s and id = %s and erased_at is null
                         and confidential_reason = %s
                         and (aml_evidence_at is null or aml_evidence_at <= %s)""",
                    (firm_id, file_id, AML_EVIDENCE, marked_by),
                ).rowcount
            )

    def delete_released(
        self, firm_id: str, file_id: uuid.UUID, remove_objects: Callable[[], object]
    ) -> bool:
        """The stored objects, then the row, its versions and statement (cascade) and its history,
        while the row is locked: a file marked as evidence again first stays whole, a mark that
        comes later finds no file. When ``remove_objects`` fails the row stays as it was."""
        with self.fdb.bound(firm_id) as c:
            row = c.execute(
                "select id from firm_file where firm_id = %s and id = %s "
                "and aml_released_at is not null for update",
                (firm_id, file_id),
            ).fetchone()
            if row is None:
                return False
            remove_objects()
            c.execute("delete from firm_file where firm_id = %s and id = %s", (firm_id, file_id))
            c.execute(
                "delete from record_activity where firm_id = %s and record_type = 'file' "
                "and record_id = %s",
                (firm_id, file_id),
            )
        return True

    # ---------------------------------------------------------------- the sweep
    def firms_with_released(self) -> list[str]:
        return self._firms(SWEEP, sql.SQL("aml_released_at is not null"))

    def firms_with_unconfirmed(self) -> list[str]:
        return self._firms(UNCONFIRMED_SWEEP, sql.SQL("aml_unconfirmed"))

    def _firms(self, sweep: str, which: sql.SQL) -> list[str]:
        """Runs without a bound firm: ``app.sweep`` lets it read the rows it names, nothing else."""
        query = sql.SQL("select distinct firm_id from firm_file where {} order by firm_id")
        with self.fdb.db.pool.connection() as c, c.transaction():
            c.execute("select set_config('app.sweep', %s, true)", (sweep,))
            rows = c.execute(query.format(which)).fetchall()
        return [str(r["firm_id"]) for r in rows]

    def unconfirmed(self, firm_id: str, marked_before: datetime) -> list[dict[str, Any]]:
        """The provisional marks of a firm older than ``marked_before``, oldest first."""
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select id, aml_evidence_at from firm_file where firm_id = %s and aml_unconfirmed "
                "and aml_released_at is null and erased_at is null and aml_evidence_at < %s "
                "order by aml_evidence_at, id",
                (firm_id, marked_before),
            ).fetchall()

    def released(self, firm_id: str) -> list[dict[str, Any]]:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from firm_file where firm_id = %s and aml_released_at is not null "
                "and erased_at is null order by aml_released_at, id",
                (firm_id,),
            ).fetchall()
