"""Firm document sorting in PostgreSQL (AF12): the keywords a firm taught, the labelled examples a
person's
corrections leave, and the sort columns of a file. Same firm binding as the files
(``FirmDatabase``)."""

from __future__ import annotations

import uuid
from typing import Any

from psycopg import Connection
from psycopg.rows import DictRow

from docscan.repositories.db import one

from .repository import FirmDatabase


class SortRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    # ---------------------------------------------------------------- keywords
    def keywords(self, firm_id: str) -> list[dict[str, Any]]:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select id, kind, keyword, weight, created_by, created_at from sort_keyword "
                "where firm_id = %s order by kind, keyword",
                (firm_id,),
            ).fetchall()

    def count_keywords(self, firm_id: str) -> int:
        with self.fdb.bound(firm_id) as c:
            row = c.execute(
                "select count(*) n from sort_keyword where firm_id = %s", (firm_id,)
            ).fetchone()
        return int(one(row)["n"])

    def add_keyword(self, firm_id: str, row: dict[str, Any]) -> dict[str, Any]:
        """The stored keyword; a phrase the firm already taught for the kind is returned as it
        is."""
        with self.fdb.bound(firm_id) as c:
            return _insert_keyword(c, firm_id, row)

    def delete_keyword(self, firm_id: str, keyword_id: uuid.UUID) -> bool:
        with self.fdb.bound(firm_id) as c:
            cur = c.execute(
                "delete from sort_keyword where firm_id = %s and id = %s", (firm_id, keyword_id)
            )
            return cur.rowcount > 0

    # ---------------------------------------------------------------- a person's decision
    def record_person_sort(
        self, firm_id: str, example: dict[str, Any], keyword: dict[str, Any] | None
    ) -> dict[str, Any] | None:
        """One transaction: the labelled example (ids and codes), the file's sort columns, and the
        keyword the person asked to teach. The file's version is not bumped: it only records who
        decided."""
        with self.fdb.bound(firm_id) as c:
            stored = _insert_keyword(c, firm_id, keyword) if keyword is not None else None
            c.execute(
                "insert into sort_example (id, firm_id, file_id, kind, guessed_type, "
                "guessed_reason, rules_version, labelled_by) values (%s,%s,%s,%s,%s,%s,%s,%s)",
                (example["id"], firm_id, example["file_id"], example["kind"],
                 example["guessed_type"], example["guessed_reason"], example["rules_version"],
                 example["labelled_by"]),
            )  # fmt: skip
            c.execute(
                "update firm_file set sort_by = 'person' where firm_id = %s and id = %s",
                (firm_id, example["file_id"]),
            )
        return stored

    def examples(self, firm_id: str, file_id: uuid.UUID) -> list[dict[str, Any]]:
        with self.fdb.bound(firm_id) as c:
            return c.execute(
                "select id, file_id, kind, guessed_type, guessed_reason, rules_version, "
                "labelled_by "
                "from sort_example where firm_id = %s and file_id = %s order by created_at",
                (firm_id, file_id),
            ).fetchall()


def _insert_keyword(c: Connection[DictRow], firm_id: str, row: dict[str, Any]) -> dict[str, Any]:
    stored = c.execute(
        "insert into sort_keyword (id, firm_id, kind, keyword, weight, example_id, created_by) "
        "values (%s,%s,%s,%s,%s,%s,%s) on conflict (firm_id, kind, keyword) do nothing "
        "returning id, kind, keyword, weight, created_by, created_at",
        (row["id"], firm_id, row["kind"], row["keyword"], row["weight"], row.get("example_id"),
         row["created_by"]),
    ).fetchone()  # fmt: skip
    if stored is not None:
        return stored
    existing = c.execute(
        "select id, kind, keyword, weight, created_by, created_at from sort_keyword "
        "where firm_id = %s and kind = %s and keyword = %s",
        (firm_id, row["kind"], row["keyword"]),
    ).fetchone()
    return one(existing)
