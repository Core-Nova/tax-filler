"""The worker's side of the firm-wide export (AF27): runs queued exports one client at a time and
expires ready ones. One idempotent pass every ``client_export_interval_seconds``, in the same loop
as the per-client export (AF28).

A run claims the job with a lease (a token and an end time, compare-and-set) so two workers never
build the same export; the lease is renewed after each client. Each client is staged on its own,
``clients/<client id>.zip`` (the current version of each of its firm files, the per-client
export's selection and paths) and ``clients/<client id>.json`` (one line per file with its
SHA-256), then marked done. A run that dies (a crashed pod) leaves the lease to run out; the next
pass claims the job again, skips the clients already done and rebuilds the one it was on (its
staging objects are overwritten, never appended). When every client is done the staged clients are
copied into ``export.zip``:

- ``clients/<client id>/files/<entity or group>/<year>/<id8>-<name>``: the client's files;
- ``manifest.json``: the export's id, the firm, when it was made, how many clients were left out
  (never which), and per client its id, file count, bytes and each file's path, id and SHA-256.

Bytes only ever pass through spooled temporary files (``SPOOL_BYTES`` in memory, then disk) and
chunked copies; no archive or file is read into memory whole. A run over ``firm_export_max_files``
or ``firm_export_max_bytes`` fails ``too_large``; one still unfinished
``firm_export_max_run_seconds`` after it first started fails ``timed_out``; after
``firm_export_max_attempts`` runs that did not finish it fails ``build_failed``. A failed or
expired export's objects are deleted. Nothing here reads a file's content; logs carry ids and
counts only.
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import shutil
import tempfile
import uuid
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import IO, Any, cast

from docscan.clients.storage import ObjectMissingError, Storage
from docscan.config import Settings
from docscan.logs import ctx

from .export_build import file_path
from .export_store import ExportStore
from .firm_export import EXPIRED, FAILED, READY, folder, stamp, zip_key
from .firm_export_repository import FirmExportRepository

log = logging.getLogger("docscan.firm.firm_export_build")
SPOOL_BYTES = 8 * 1024 * 1024
CHUNK = 1024 * 1024
TOO_LARGE, BUILD_FAILED, TIMED_OUT = "too_large", "build_failed", "timed_out"
RETRIED = (ObjectMissingError, OSError, ValueError, zipfile.BadZipFile)


@dataclass(frozen=True)
class FirmSweepResult:
    built: int = 0
    failed: int = 0
    expired: int = 0


class HashingSink(io.BufferedIOBase):
    """Passes every chunk on to ``target`` and keeps its SHA-256 and size."""

    def __init__(self, target: IO[bytes]):
        super().__init__()
        self.target, self.digest, self.size = target, hashlib.sha256(), 0

    def writable(self) -> bool:
        return True

    def write(self, data: Any) -> int:
        chunk = bytes(data)
        self.digest.update(chunk)
        self.size += len(chunk)
        self.target.write(chunk)
        return len(chunk)


def file_digest(stream: IO[bytes]) -> str:
    """SHA-256 of a seekable stream read in chunks from its start."""
    digest = hashlib.sha256()
    stream.seek(0)
    chunk = stream.read(CHUNK)
    while chunk:
        digest.update(chunk)
        chunk = stream.read(CHUNK)
    return digest.hexdigest()


def copy_entries(source: zipfile.ZipFile, target: zipfile.ZipFile, base: str) -> None:
    """Every entry of ``source`` into ``target`` under ``base``, in chunks."""
    for info in source.infolist():
        with source.open(info) as reader, target.open(base + info.filename, "w") as writer:
            shutil.copyfileobj(reader, writer, CHUNK)


class ArchiveWriter:
    """The bytes of a firm export: staging one client and assembling the archive. Knows the
    object store only."""

    def __init__(self, storage: Storage):
        self.storage = storage

    def client_key(self, firm: str, export_id: str, client: str, suffix: str) -> str:
        return f"{folder(self.storage, firm, export_id)}clients/{uuid.UUID(str(client))}.{suffix}"

    def stage(self, ids: tuple[str, str, str], rows: list[dict[str, Any]]) -> tuple[int, int]:
        """Writes the client's files (stored, uncompressed) and their manifest lines; returns the
        file count and bytes."""
        firm, export_id, client = ids
        lines: list[dict[str, Any]] = []
        with tempfile.SpooledTemporaryFile(max_size=SPOOL_BYTES) as spool:
            with zipfile.ZipFile(spool, "w", compression=zipfile.ZIP_STORED) as zf:
                lines.extend(self._stage_file(zf, row) for row in rows)
            spool.seek(0)
            key = self.client_key(firm, export_id, client, "zip")
            self.storage.put_stream(key, spool, "application/zip")
        part = json.dumps({"clientId": str(client), "files": lines}, ensure_ascii=False)
        self.storage.put(
            self.client_key(firm, export_id, client, "json"), part.encode(), "application/json"
        )
        return len(lines), sum(line["size"] for line in lines)

    def _stage_file(self, zf: zipfile.ZipFile, row: dict[str, Any]) -> dict[str, Any]:
        path = file_path(row)
        with zf.open(path, "w") as target:
            sink = HashingSink(target)
            self.storage.get_stream(row["storage_key"], cast(IO[bytes], sink))
        return {
            "path": path, "id": str(row["id"]),
            "entityId": str(row["entity_id"]) if row.get("entity_id") else None,
            "year": row["year"], "kind": row.get("kind"), "period": row.get("period"),
            "size": sink.size, "contentType": row.get("content_type"),
            "sha256": sink.digest.hexdigest(),
        }  # fmt: skip

    def assemble(self, job: dict[str, Any], clients: list[str], moment: datetime) -> dict[str, Any]:
        """``export.zip`` from the staged clients; returns its size, SHA-256 and file count."""
        firm, export_id = str(job["firm_id"]), str(job["id"])
        manifest: dict[str, Any] = {
            "exportVersion": 1, "exportId": export_id, "firmId": firm,
            "generatedAt": stamp(moment), "clientCount": len(clients),
            "clientsLeftOut": job["left_out"], "fileCount": 0, "bytes": 0, "clients": [],
        }  # fmt: skip
        with tempfile.SpooledTemporaryFile(max_size=SPOOL_BYTES) as spool:
            with zipfile.ZipFile(spool, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for client in clients:
                    entry = self._copy_client(zf, (firm, export_id, client))
                    manifest["clients"].append(entry)
                    manifest["fileCount"] += entry["fileCount"]
                    manifest["bytes"] += entry["bytes"]
                zf.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
            size = spool.tell()
            digest = file_digest(spool)
            spool.seek(0)
            self.storage.put_stream(
                zip_key(self.storage, firm, export_id), spool, "application/zip"
            )
        return {"size": size, "sha256": digest, "file_count": manifest["fileCount"]}

    def _copy_client(self, zf: zipfile.ZipFile, ids: tuple[str, str, str]) -> dict[str, Any]:
        firm, export_id, client = ids
        part = json.loads(self.storage.get(self.client_key(firm, export_id, client, "json")))
        base = f"clients/{uuid.UUID(str(client))}/"
        with tempfile.SpooledTemporaryFile(max_size=SPOOL_BYTES) as staged:
            self.storage.get_stream(self.client_key(firm, export_id, client, "zip"), staged)
            staged.seek(0)
            with zipfile.ZipFile(staged) as source:
                copy_entries(source, zf, base)
        files = [{**line, "path": base + line["path"]} for line in part["files"]]
        return {
            "clientId": str(client), "folder": base, "fileCount": len(files),
            "bytes": sum(line["size"] for line in files), "files": files,
        }  # fmt: skip


class FirmExportBuilder:
    def __init__(
        self,
        settings: Settings,
        repo: FirmExportRepository,
        stores: tuple[ExportStore, ArchiveWriter],
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
    ):
        self.s, self.repo, self._now = settings, repo, now
        self.files, self.writer = stores

    def sweep(self) -> FirmSweepResult:
        """Blocking: call it in a thread."""
        built = failed = expired = 0
        for due in self.repo.due(self._now()):
            outcome = self._one(str(due["firm_id"]), str(due["id"]))
            built += outcome == READY
            failed += outcome == FAILED
            expired += outcome == EXPIRED
        if built or failed or expired:
            log.info("firm exports swept", extra=ctx(built=built, failed=failed, expired=expired))
        return FirmSweepResult(built, failed, expired)

    def _one(self, firm: str, export_id: str) -> str | None:
        job = self.repo.get(firm, export_id)
        if job is None:
            return None
        if job["status"] == READY:
            return self._expire(job)
        now = self._now()
        claimed = self.repo.claim(firm, export_id, now, now + self._lease())
        if claimed is None:
            return None  # another worker holds it
        if claimed["attempts"] > self.s.firm_export_max_attempts:
            return self._fail(claimed, BUILD_FAILED)
        if self._out_of_time(claimed):
            return self._fail(claimed, TIMED_OUT)
        try:
            return self._run(claimed)
        except RETRIED as exc:
            log.warning(
                "firm export run stopped", extra=ctx(exportId=export_id, error=type(exc).__name__)
            )
            self.repo.update(claimed, {"lease_until": self._now()}, claimed["lease_token"])
            return None

    def _lease(self) -> timedelta:
        return timedelta(seconds=self.s.firm_export_lease_seconds)

    def _out_of_time(self, job: dict[str, Any]) -> bool:
        """True once the job has run ``firm_export_max_run_seconds`` since it first started."""
        limit = timedelta(seconds=self.s.firm_export_max_run_seconds)
        return job["started_at"] is not None and self._now() - job["started_at"] > limit

    def _over(self, files: int, size: int) -> bool:
        return files > self.s.firm_export_max_files or size > self.s.firm_export_max_bytes

    def _run(self, job: dict[str, Any]) -> str | None:
        firm, export_id = str(job["firm_id"]), str(job["id"])
        if self._over(*self.repo.totals(firm, export_id)):
            return self._fail(job, TOO_LARGE)
        clients = self.repo.clients(firm, export_id)
        files = sum(c["file_count"] or 0 for c in clients if c["done_at"] is not None)
        size = sum(c["bytes"] or 0 for c in clients if c["done_at"] is not None)
        for row in (c for c in clients if c["done_at"] is None):
            if self._out_of_time(job):
                return self._fail(job, TIMED_OUT)
            client = str(row["client_id"])
            stored = self.files.client_files(firm, client)
            files += len(stored)
            size += sum(int(f["size"] or 0) for f in stored)
            if self._over(files, size):
                return self._fail(job, TOO_LARGE)
            counts = self.writer.stage((firm, export_id, client), stored)
            now = self._now()
            if not self.repo.client_done(job, client, counts, (now, now + self._lease())):
                return None  # the lease was lost: the worker holding it goes on
        return self._finish(job, [str(c["client_id"]) for c in clients])

    def _finish(self, job: dict[str, Any], clients: list[str]) -> str | None:
        built = self.writer.assemble(job, clients, self._now())
        ready = self._now()
        expires = ready + timedelta(days=self.s.client_export_ttl_days)
        changes = {
            "status": READY, "ready_at": ready, "updated_at": ready, "lease_token": None,
            "lease_until": None, "expires_at": expires, **built,
        }  # fmt: skip
        if not self.repo.update(job, changes, job["lease_token"]):
            return None
        self._remove(job, keep_zip=True)
        log.info("firm export ready", extra=ctx(exportId=str(job["id"]), files=built["file_count"]))
        return READY

    def _fail(self, job: dict[str, Any], failure: str) -> str:
        self._remove(job, keep_zip=False)
        moment = self._now()
        changes = {
            "status": FAILED, "failure": failure, "updated_at": moment, "lease_token": None,
            "lease_until": None,
        }  # fmt: skip
        self.repo.update(job, changes, job["lease_token"])
        log.info("firm export failed", extra=ctx(exportId=str(job["id"]), failure=failure))
        return FAILED

    def _expire(self, job: dict[str, Any]) -> str | None:
        expires = job.get("expires_at")
        if expires is None or expires > self._now():
            return None
        self._remove(job, keep_zip=False)
        self.repo.update(job, {"status": EXPIRED, "updated_at": self._now()}, None)
        return EXPIRED

    def _remove(self, job: dict[str, Any], keep_zip: bool) -> None:
        """Deletes the staged clients and, unless kept, the archive."""
        storage = self.writer.storage
        keep = zip_key(storage, job["firm_id"], job["id"]) if keep_zip else None
        for key in storage.keys(folder(storage, job["firm_id"], job["id"])):
            if key != keep:
                storage.delete_object(key)
