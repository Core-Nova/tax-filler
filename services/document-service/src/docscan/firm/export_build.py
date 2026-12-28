"""The worker's side of a client's export (AF28): builds the zip, expires it, gives up on an
export the BFF never finished. One idempotent pass every ``client_export_interval_seconds``.

The zip (``export.zip``) holds:

- ``README.txt``: what is inside, in Bulgarian and English;
- ``manifest.json``: the client's id, the purpose, when it was made, the record counts per part and
  type and one line per file (path, id, entity, year, kind, period, size);
- ``records/<part>.json``: what each service answered, as the BFF sent it;
- ``records/<part>/<type>.csv``: one row per record (id, status, times, then every other field;
  nested values as JSON; a cell that a spreadsheet would read as a formula starts with ``'``);
- ``files/<entity or group>/<year>/<id8>-<name>``: the current version of each firm file of the
  client (not the bin, not the replaced versions, never a confidential file: V23).

Nothing here reads a file's content; logs carry ids and counts only.
"""

from __future__ import annotations

import csv
import io
import json
import logging
import re
import tempfile
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import IO, Any

from docscan.clients.storage import ObjectMissingError
from docscan.config import Settings
from docscan.logs import ctx

from .export import BUILDING, COLLECTING, EXPIRED, FAILED, PARTS, READY, stamp
from .export_store import ExportStore

log = logging.getLogger("docscan.firm.export_build")
SPOOL_BYTES = 32 * 1024 * 1024
HEAD = ("id", "status", "version", "createdAt", "updatedAt")
FORMULA_START = ("=", "+", "-", "@", "\t", "\r")
UNSAFE_NAME = re.compile(r"[^\w.\- ]+", re.UNICODE)
README = """Taxfiller: client export / Износ на данни за клиент

BG: Този архив съдържа данните, които кантората пази за клиента: records/ (записите от всяка услуга
като JSON и CSV), files/ (документите на клиента, текущата версия на всеки) и manifest.json (списък
на съдържанието). Връзката за изтегляне е валидна кратко; архивът се изтрива след 7 дни.

EN: This archive holds what the firm keeps about the client: records/ (each service's records as
JSON and CSV), files/ (the client's documents, the current version of each) and manifest.json (the
list of contents). The download link is short-lived; the archive is deleted after 7 days.
"""


@dataclass(frozen=True)
class SweepResult:
    built: int = 0
    failed: int = 0
    expired: int = 0


def _parse(text: str | None) -> datetime | None:
    return datetime.fromisoformat(text.replace("Z", "+00:00")) if text else None


def csv_cell(value: Any) -> str:
    """A cell: nested values as JSON, a formula-looking text made inert."""
    if value is None:
        return ""
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    return "'" + text if text.startswith(FORMULA_START) else text


def _fields(item: dict[str, Any]) -> dict[str, Any]:
    """What a record says beside the head columns: its ``data``, and the fields next to it. A
    payment has no ``data``: its amount and date stand in the record itself."""
    beside = {k: v for k, v in item.items() if k not in HEAD and k != "data"}
    return {**beside, **(item.get("data") or {})}


def records_csv(items: list[dict[str, Any]]) -> str:
    """One row per record: id, status, version, times, then every other field by name."""
    rows = [(item, _fields(item)) for item in items]
    keys = sorted({k for _, fields in rows for k in fields})
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow([*HEAD, *keys])
    for item, fields in rows:
        status = item.get("status")
        head = {**item, "status": status.get("key") if isinstance(status, dict) else status}
        cells = [head.get(k) for k in HEAD] + [fields.get(k) for k in keys]
        writer.writerow([csv_cell(v) for v in cells])
    return out.getvalue()


def file_path(row: dict[str, Any]) -> str:
    folder = str(row["entity_id"]) if row.get("entity_id") else "group"
    name = UNSAFE_NAME.sub("_", str(row["name"])).strip(" .") or "file"
    return f"files/{folder}/{row['year']}/{str(row['id'])[:8]}-{name[:120]}"


class ExportBuilder:
    def __init__(
        self,
        settings: Settings,
        store: ExportStore,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
    ):
        self.s, self.store, self._now = settings, store, now

    def sweep(self) -> SweepResult:
        """Blocking: call it in a thread."""
        built = failed = expired = 0
        for listed in self.store.every():
            with self.store.alone(listed["id"]) as mine:
                # read again under the lock: another worker may have finished it since the listing
                job = self.store.load(listed["firmId"], listed["id"]) if mine else None
                outcome = self._one(job) if job else None
            built += outcome == READY
            failed += outcome == FAILED
            expired += outcome == EXPIRED
        if built or failed or expired:
            log.info("client exports swept", extra=ctx(built=built, failed=failed, expired=expired))
        return SweepResult(built, failed, expired)

    def _one(self, job: dict[str, Any]) -> str | None:
        now = self._now()
        status = job.get("status")
        if status == BUILDING:
            return self._build(job)
        if status == COLLECTING and self._older(
            job, "updatedAt", timedelta(minutes=self.s.client_export_collect_minutes)
        ):
            return self._close(job, FAILED, "collect_timeout")
        expires = _parse(job.get("expiresAt"))
        if status == READY and expires is not None and expires <= now:
            return self._close(job, EXPIRED, None)
        return None

    def _older(self, job: dict[str, Any], key: str, age: timedelta) -> bool:
        moment = _parse(job.get(key))
        return moment is not None and moment <= self._now() - age

    def _close(self, job: dict[str, Any], status: str, failure: str | None) -> str:
        self.store.remove(job["firmId"], job["id"])
        job.update(
            status=status, failure=failure or job.get("failure"), updatedAt=stamp(self._now())
        )
        self.store.save(job)
        return status

    def _build(self, job: dict[str, Any]) -> str:
        firm, export_id = job["firmId"], job["id"]
        try:
            with tempfile.SpooledTemporaryFile(max_size=SPOOL_BYTES) as spool:
                manifest = self._write_zip(job, spool)
                size = spool.tell()
                spool.seek(0)
                self.store.storage.put_stream(
                    self.store.zip_key(firm, export_id), spool, "application/zip"
                )
        except (ObjectMissingError, ValueError, OSError) as exc:
            log.error(
                "client export failed", extra=ctx(exportId=export_id, error=type(exc).__name__)
            )
            return self._close(job, FAILED, "build_failed")
        for name in PARTS:  # the zip holds them now
            self.store.storage.delete_object(self.store.part_key(firm, export_id, name))
        ready = self._now()
        job.update(
            status=READY, readyAt=stamp(ready), updatedAt=stamp(ready), size=size,
            expiresAt=stamp(ready + timedelta(days=self.s.client_export_ttl_days)),
            fileCount=len(manifest["files"]),
        )  # fmt: skip
        self.store.save(job)
        return READY

    def _write_zip(self, job: dict[str, Any], sink: IO[bytes]) -> dict[str, Any]:
        manifest: dict[str, Any] = {
            "exportVersion": 1, "clientId": job["clientId"], "purpose": job["purpose"],
            "generatedAt": stamp(self._now()), "records": {}, "files": [],
        }  # fmt: skip
        with zipfile.ZipFile(sink, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("README.txt", README)
            for name in PARTS:
                manifest["records"][name] = self._write_part(zf, job, name)
            for row in self.store.client_files(job["firmId"], job["clientId"], for_client=True):
                manifest["files"].append(self._write_file(zf, row))
            zf.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
        return manifest

    def _write_part(self, zf: zipfile.ZipFile, job: dict[str, Any], name: str) -> dict[str, int]:
        part = self.store.part(job["firmId"], job["id"], name)
        zf.writestr(f"records/{name}.json", json.dumps(part, ensure_ascii=False, indent=2))
        counts: dict[str, int] = {}
        for record_type, value in part.items():
            items = value.get("items") if isinstance(value, dict) else None
            if not isinstance(items, list):
                continue
            records = [item for item in items if isinstance(item, dict)]
            counts[record_type] = len(records)
            zf.writestr(f"records/{name}/{record_type}.csv", records_csv(records))
        return counts

    def _write_file(self, zf: zipfile.ZipFile, row: dict[str, Any]) -> dict[str, Any]:
        path = file_path(row)
        with zf.open(path, "w") as target:
            self.store.storage.get_stream(row["storage_key"], target)
        return {
            "path": path, "id": str(row["id"]),
            "entityId": str(row["entity_id"]) if row.get("entity_id") else None,
            "year": row["year"], "kind": row.get("kind"), "period": row.get("period"),
            "size": row.get("size"), "contentType": row.get("content_type"),
        }  # fmt: skip
