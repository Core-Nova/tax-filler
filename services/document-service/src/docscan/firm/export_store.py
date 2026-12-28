"""Where a client's export lives (AF28): one folder per export in object storage,
``<prefix>client-exports/<firm>/<export>/``, holding ``job.json`` (the export's state), the record
parts the BFF sent (``parts/<name>.json``) and, once built, ``export.zip``.

No table: an export lives at most ``client_export_ttl_days`` and is only ever read by its firm and
id or listed for one client, so its state sits next to its bytes and goes with them. The firm in
the key comes from the caller's token, never from the request. ``client_files`` reads the client's
firm files (the only database read), bound to the firm like every firm query.
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any
from urllib.parse import quote

from docscan.clients.storage import ObjectMissingError, Storage
from docscan.repositories.db import one

from .repository import FirmDatabase

ROOT = "client-exports/"
JOB = "job.json"
ZIP = "export.zip"


class ExportStore:
    def __init__(self, storage: Storage, firm_db: FirmDatabase):
        self.storage, self.fdb = storage, firm_db

    # keys ------------------------------------------------------------------------------
    def _root(self) -> str:
        return f"{self.storage.prefix}{ROOT}"

    def folder(self, firm: str, export_id: str) -> str:
        return f"{self._root()}{quote(str(firm), safe='')}/{quote(str(export_id), safe='')}/"

    def part_key(self, firm: str, export_id: str, name: str) -> str:
        return f"{self.folder(firm, export_id)}parts/{name}.json"

    def zip_key(self, firm: str, export_id: str) -> str:
        return self.folder(firm, export_id) + ZIP

    # export state ------------------------------------------------------------------------
    def save(self, job: dict[str, Any]) -> None:
        key = self.folder(job["firmId"], job["id"]) + JOB
        self.storage.put(key, json.dumps(job).encode(), "application/json")

    def load(self, firm: str, export_id: str) -> dict[str, Any] | None:
        try:
            raw = self.storage.get(self.folder(firm, export_id) + JOB)
        except ObjectMissingError:
            return None
        job = json.loads(raw)
        return job if job.get("firmId") == str(firm) else None

    def of_firm(self, firm: str) -> list[dict[str, Any]]:
        prefix = f"{self._root()}{quote(str(firm), safe='')}/"
        return list(self._jobs(prefix))

    def every(self) -> list[dict[str, Any]]:
        """Every export of every firm, for the worker's sweep."""
        return list(self._jobs(self._root()))

    def _jobs(self, prefix: str) -> Iterator[dict[str, Any]]:
        for key in self.storage.keys(prefix):
            if not key.endswith("/" + JOB):
                continue
            try:
                yield json.loads(self.storage.get(key))
            except (ObjectMissingError, ValueError):
                continue  # removed meanwhile, or not ours: skipped

    @contextmanager
    def alone(self, export_id: str) -> Iterator[bool]:
        """Whether this worker may work on the export now: a database lock held while the block runs
        and gone with the connection when a worker dies. False: another worker is on it."""
        with self.fdb.db.pool.connection() as c:
            key = f"client-export:{export_id}"
            row = one(
                c.execute(
                    "select pg_try_advisory_lock(hashtextextended(%s, 0)) as mine", (key,)
                ).fetchone()
            )
            c.commit()  # the lock belongs to the session: no transaction stays open for the build
            try:
                yield bool(row["mine"])
            finally:
                if row["mine"]:
                    c.execute("select pg_advisory_unlock(hashtextextended(%s, 0))", (key,))

    # parts and bytes ---------------------------------------------------------------------
    def put_part(self, firm: str, export_id: str, name: str, data: bytes) -> None:
        self.storage.put(self.part_key(firm, export_id, name), data, "application/json")

    def part(self, firm: str, export_id: str, name: str) -> Any:
        return json.loads(self.storage.get(self.part_key(firm, export_id, name)))

    def remove(self, firm: str, export_id: str, keep_job: bool = True) -> None:
        """Deletes the parts and the zip; the state stays (as failed or expired) unless told."""
        for key in self.storage.keys(self.folder(firm, export_id)):
            if keep_job and key.endswith("/" + JOB):
                continue
            self.storage.delete_object(key)

    # the client's firm files ---------------------------------------------------------------
    def client_files(
        self, firm: str, client: str, for_client: bool = False
    ) -> list[dict[str, Any]]:
        """The client's stored firm files (not in the bin, not refused or still uploading), the
        current version of each. ``for_client``: the export handed to the client (AF28) leaves
        out confidential files (V23, no tipping-off); the firm's own export (AF27) keeps them."""
        with self.fdb.bound(firm) as c:
            return c.execute(
                """select id, entity_id, year, kind, period, name, content_type, size,
                          storage_key, revision, created_at
                   from firm_file
                   where firm_id = %s and client_id = %s and deleted_at is null
                     and erased_at is null
                     and status not in ('uploading', 'rejected')
                     and not (%s and confidential)
                   order by year, name, id""",
                (firm, client, for_client),
            ).fetchall()
