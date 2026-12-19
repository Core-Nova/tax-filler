"""An export of every client's firm files (AF27, flag ``firm.firm_export`` on top of ``firm.files``,
targeting key: the firm; either off, every route is 404).

A partner asks for the firm's files in one archive (for example when the firm changes software).
The request decides ``client.offboard`` (the partner-only permission the per-client export, AF28,
already uses for data actions) on the export as a firm record and leaves a decision record; it
then decides the same permission on each client that holds files, unrecorded, with the access
projection's restrictions: a client the starter may not see is left out and only counted. The job
is queued; the worker (``firm_export_build``) builds it one client at a time. At most one export
per firm is queued or running (409 ``export_running`` with its ``exportId``).

Status, list and link decide the same permission on the export again (a recorded decision each),
so only a partner of the same firm reaches them; another firm's export is 404. A ready archive is
fetched through a pre-signed link of ``client_export_link_ttl`` seconds and deleted after
``client_export_ttl_days``, as the per-client export. Logs carry ids and counts only.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from docscan.authz import Allow, DecisionContext, Resource, decide
from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.flags import FIRM_EXPORT, FlagClient
from docscan.logs import ctx
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found

from .access import FileAccess
from .firm_export_repository import ExportRunningError, FirmExportRepository

log = logging.getLogger("docscan.firm.firm_export")

PERMISSION = "client.offboard"
RESOURCE_TYPE = "firm_export"
CLIENT_TYPE = "client"
ROOT = "firm-exports/"
ZIP = "export.zip"
QUEUED, RUNNING, READY, FAILED, EXPIRED = "queued", "running", "ready", "failed", "expired"
LIST_LIMIT = 20


def _utc_now() -> datetime:
    return datetime.now(UTC)


def stamp(moment: datetime | None) -> str | None:
    if moment is None:
        return None
    return moment.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def folder(storage: Storage, firm: str, export_id: str) -> str:
    """``<prefix>firm-exports/<firm>/<export>/``: ids only, the firm from the job's row."""
    return f"{storage.prefix}{ROOT}{uuid.UUID(str(firm))}/{uuid.UUID(str(export_id))}/"


def zip_key(storage: Storage, firm: str, export_id: str) -> str:
    return folder(storage, firm, export_id) + ZIP


def view(job: dict[str, Any]) -> dict[str, Any]:
    """The export as the API shows it (contracts/openapi/document.yaml ``FirmExport``)."""
    return {
        "id": str(job["id"]), "status": job["status"], "requestedBy": job["requested_by"],
        "createdAt": stamp(job["created_at"]), "updatedAt": stamp(job["updated_at"]),
        "startedAt": stamp(job.get("started_at")), "readyAt": stamp(job.get("ready_at")),
        "expiresAt": stamp(job.get("expires_at")), "clientsTotal": job["clients_total"],
        "clientsDone": job["clients_done"], "clientsLeftOut": job["left_out"],
        "fileCount": job.get("file_count"), "size": job.get("size"),
        "sha256": job.get("sha256"), "failure": job.get("failure"),
    }  # fmt: skip


class FirmExportService:
    def __init__(
        self,
        settings: Settings,
        repo: FirmExportRepository,
        deps: tuple[FileAccess, Storage, FlagClient],
        now: Callable[[], datetime] = _utc_now,
    ):
        self.s, self.repo, self._now = settings, repo, now
        self.access, self.storage, self.flags = deps

    # gate and decisions ----------------------------------------------------------------------
    def _firm(self, principal: Principal) -> str:
        """The caller's firm when both flags are on for it; else 404 (as if the route were not
        there)."""
        firm = self.access.firm_of(principal)  # firm.files
        if not self.flags.enabled(FIRM_EXPORT, firm):
            raise not_found("not_found")
        return firm

    def _decide(self, principal: Principal, export_id: str) -> None:
        """The recorded decision on the export as a firm record (no client): partners only."""
        self.access.require_permission(
            principal, PERMISSION, {"type": RESOURCE_TYPE, "id": export_id, "client": None}
        )

    def _visible(self, principal: Principal, firm: str) -> tuple[list[str], int]:
        """The clients holding files that the starter may export, and how many were left out."""
        rows = self.repo.candidates(firm)
        context = DecisionContext(
            now=self._now,
            restricted_clients={
                str(r["client_id"]): frozenset(r["members"]) for r in rows if r["restricted"]
            },
        )
        person, chosen = principal.person(), []
        for row in rows:
            client = str(row["client_id"])
            resource = Resource(CLIENT_TYPE, client, firm=firm, client=client)
            if isinstance(decide(person, PERMISSION, resource, context), Allow):
                chosen.append(client)
        return chosen, len(rows) - len(chosen)

    def _job(self, principal: Principal, export_id: str) -> dict[str, Any]:
        firm = self._firm(principal)
        if not _is_uuid(export_id):
            raise not_found("not_found")
        job = self.repo.get(firm, export_id)
        if job is None:
            raise not_found("not_found")
        self._decide(principal, export_id)
        return job

    # use cases ---------------------------------------------------------------------------------
    def start(self, principal: Principal) -> dict[str, Any]:
        firm = self._firm(principal)
        export_id = str(uuid.uuid4())
        self._decide(principal, export_id)
        running = self.repo.active(firm)
        if running is not None:
            raise _running(running)
        clients, left_out = self._visible(principal, firm)
        job = {
            "id": export_id, "firm_id": firm, "requested_by": principal.subject,
            "left_out": left_out, "created_at": self._now(),
        }  # fmt: skip
        try:
            created = self.repo.create(job, clients)
        except ExportRunningError:
            running = self.repo.active(firm)
            raise _running(running) from None
        log.info(
            "firm export queued",
            extra=ctx(exportId=export_id, clients=len(clients), leftOut=left_out),
        )
        return view(created)

    def get(self, principal: Principal, export_id: str) -> dict[str, Any]:
        return view(self._job(principal, export_id))

    def list(self, principal: Principal) -> dict[str, Any]:
        firm = self._firm(principal)
        self._decide(principal, "-")
        return {"items": [view(j) for j in self.repo.of_firm(firm, LIST_LIMIT)]}

    def link(self, principal: Principal, export_id: str) -> dict[str, Any]:
        """A pre-signed GET of the archive, valid ``client_export_link_ttl`` seconds; each one is
        a recorded decision."""
        job = self._job(principal, export_id)
        if job["status"] != READY:
            raise ProblemError(409, f"export_{job['status']}", "Export not in that state")
        ttl = self.s.client_export_link_ttl
        name = f"firm-export-{job['ready_at'].astimezone(UTC).date().isoformat()}.zip"
        url = self.storage.presign_get(zip_key(self.storage, job["firm_id"], job["id"]), ttl, name)
        log.info("firm export link issued", extra=ctx(exportId=export_id))
        expires = stamp(self._now() + timedelta(seconds=ttl))
        return {"url": url, "expiresInSeconds": ttl, "expiresAt": expires}


def _running(job: dict[str, Any] | None) -> ProblemError:
    extra: dict[str, object] = {"exportId": str(job["id"])} if job is not None else {}
    return ProblemError(409, "export_running", "An export is already running", extra=extra)


def _is_uuid(value: str) -> bool:
    try:
        return str(uuid.UUID(value)) == value.lower()
    except ValueError:
        return False
