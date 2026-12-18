"""The rows of a client's firm documents index (AF41 phase 2). Same firm binding as the files
(``FirmDatabase``): every query filters by ``firm_id`` and forced row-level security is the second
line of defence. Metadata columns only: never the note, the storage key or the content."""

from __future__ import annotations

from typing import Any

from .repository import FirmDatabase


class BridgeRepository:
    def __init__(self, firm_db: FirmDatabase):
        self.fdb = firm_db

    def index_rows(
        self, firm_id: str, client_id: str, filters: dict[str, Any], limit: int
    ) -> list[dict[str, Any]]:
        """The client's stored files (not in the bin, not refused, not still uploading), at most
        ``limit``, oldest year first. ``filters``: ``entity`` and ``year``, each optional."""
        where = [
            "firm_id = %s", "client_id = %s", "deleted_at is null",
            "status not in ('uploading', 'rejected')",
        ]  # fmt: skip
        args: list[Any] = [firm_id, client_id]
        for column, key in (("entity_id", "entity"), ("year", "year")):
            if filters.get(key) is not None:
                where.append(f"{column} = %s")
                args.append(filters[key])
        sql = (
            "select id, entity_id, year, period, kind, status, doc_status, source, name, "
            "content_type, size, page_count, created_at from firm_file "
            f"where {' and '.join(where)} "
            "order by year, period nulls first, created_at, id limit %s"
        )
        with self.fdb.bound(firm_id) as c:
            return c.execute(sql, [*args, limit]).fetchall()
