"""AML evidence in PostgreSQL (L1-12): the end of a hold, the release for deletion and the deletion
of a released file. Same firm binding as the files (``FirmDatabase``). A file marked again after the
moment a release speaks of is the evidence of another AML file: such a release changes nothing."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import datetime
from typing import Any

from .model import AML_EVIDENCE, MARKED, Activity
from .repository import FirmDatabase, add_activity

SWEEP = "aml_released"


class EvidenceRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    def find(self, firm_id: str, file_id: uuid.UUID) -> dict[str, Any] | None:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from firm_file where firm_id = %s and id = %s and erased_at is null",
                (firm_id, file_id),
            ).fetchone()

    def end_hold(self, firm_id: str, file_id: uuid.UUID, marked_by: datetime, actor: str) -> bool:
        """The file stays, as one a member marked confidential (who may then unmark it)."""
        with self.fdb.bound(firm_id) as c:
            changed = c.execute(
                """update firm_file set confidential_reason = %s, aml_evidence_at = null,
                       aml_released_at = null, version = version + 1, updated_at = now()
                   where firm_id = %s and id = %s and erased_at is null
                     and confidential_reason = %s
                     and (aml_evidence_at is null or aml_evidence_at <= %s)""",
                (MARKED, firm_id, file_id, AML_EVIDENCE, marked_by),
            ).rowcount
            if changed:
                line = Activity(actor, "system", changes=("confidential",))
                add_activity(c, firm_id, file_id, line)
        return bool(changed)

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
        """Runs without a bound firm: ``app.sweep`` lets it read released rows, nothing else."""
        with self.fdb.db.pool.connection() as c, c.transaction():
            c.execute("select set_config('app.sweep', %s, true)", (SWEEP,))
            rows = c.execute(
                "select distinct firm_id from firm_file where aml_released_at is not null "
                "order by firm_id"
            ).fetchall()
        return [str(r["firm_id"]) for r in rows]

    def released(self, firm_id: str) -> list[dict[str, Any]]:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select * from firm_file where firm_id = %s and aml_released_at is not null "
                "and erased_at is null order by aml_released_at, id",
                (firm_id,),
            ).fetchall()
