"""A client's data export (AF28, flag ``firm.data_protection``, targeting key: the firm).

A partner asks for everything the firm holds about one client group: for an access request of the
client, or as the hand-over package when the client leaves (``purpose``). The BFF opens an export
here, collects the client's records from practice, work, billing, conversation and accounting (a
part per module: ``vat``, ``payroll``, ``books``, ``corporate``) with the partner's own token (each
service decides and records those reads itself) and sends each answer as a part; ``build`` hands
the export to the worker (``export_build``), which zips the parts, a CSV per record type and the
client's firm files. A ready zip is fetched through a pre-signed link of
``client_export_link_ttl`` seconds, issued per request and recorded; the zip is deleted after
``client_export_ttl_days``.

Every route decides ``client.offboard`` (partners) on the client group and leaves a decision record
with the client's id. Off for the firm, every route is 404. Logs carry ids and counts only.
"""

from __future__ import annotations

import json
import logging
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from docscan.config import Settings
from docscan.flags import FIRM_DATA_PROTECTION, FlagClient
from docscan.logs import ctx
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found

from .access import FileAccess
from .export_store import ExportStore

log = logging.getLogger("docscan.firm.export")

PERMISSION = "client.offboard"
CLIENT_TYPE = "client"
PARTS = (
    "practice",
    "work",
    "billing",
    "conversation",
    "vat",
    "payroll",
    "books",
    "corporate",
)
PURPOSES = ("export", "handover")
COLLECTING, BUILDING, READY, FAILED, EXPIRED = (
    "collecting",
    "building",
    "ready",
    "failed",
    "expired",
)


def _utc_now() -> datetime:
    return datetime.now(UTC)


def stamp(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def view(job: dict[str, Any]) -> dict[str, Any]:
    """The export as the API shows it (contracts/openapi/document.yaml ``ClientExport``)."""
    return {key: job.get(key) for key in (
        "id", "clientId", "purpose", "status", "parts", "requestedBy", "createdAt", "updatedAt",
        "readyAt", "expiresAt", "fileCount", "size", "failure",
    )}  # fmt: skip


class ClientExportService:
    def __init__(
        self,
        settings: Settings,
        store: ExportStore,
        deps: tuple[FileAccess, FlagClient],
        now: Callable[[], datetime] = _utc_now,
    ):
        self.s, self.store, self._now = settings, store, now
        self.access, self.flags = deps

    # gate and decision -----------------------------------------------------------------------
    def _firm(self, principal: Principal) -> str:
        firm = principal.firm
        if firm is None or not self.flags.enabled(FIRM_DATA_PROTECTION, firm):
            raise not_found("not_found")
        return firm

    def _decide(self, principal: Principal, client: str) -> None:
        self.access.require_permission(
            principal, PERMISSION, {"type": CLIENT_TYPE, "id": client, "client": client}
        )

    def _job(self, principal: Principal, export_id: str) -> dict[str, Any]:
        """The firm's export, after the decision on its client; another firm's or none is 404."""
        firm = self._firm(principal)
        if not _is_uuid(export_id):
            raise not_found("not_found")
        job = self.store.load(firm, export_id)
        if job is None:
            raise not_found("not_found")
        self._decide(principal, job["clientId"])
        return job

    # use cases -----------------------------------------------------------------------------
    def create(self, principal: Principal, client: str, purpose: str) -> dict[str, Any]:
        firm = self._firm(principal)
        self._decide(principal, client)
        moment = stamp(self._now())
        job: dict[str, Any] = {
            "id": str(uuid.uuid4()), "firmId": firm, "clientId": client, "purpose": purpose,
            "status": COLLECTING, "parts": [], "requestedBy": principal.subject,
            "createdAt": moment, "updatedAt": moment, "readyAt": None, "expiresAt": None,
            "fileCount": None, "size": None, "failure": None,
        }  # fmt: skip
        self.store.save(job)
        log.info("client export opened", extra=ctx(exportId=job["id"], purpose=purpose))
        return view(job)

    def list(self, principal: Principal, client: str) -> dict[str, Any]:
        firm = self._firm(principal)
        self._decide(principal, client)
        jobs = [j for j in self.store.of_firm(firm) if j.get("clientId") == client]
        jobs.sort(key=lambda j: j.get("createdAt") or "", reverse=True)
        return {"items": [view(j) for j in jobs]}

    def get(self, principal: Principal, export_id: str) -> dict[str, Any]:
        return view(self._job(principal, export_id))

    def put_part(self, principal: Principal, export_id: str, name: str, data: bytes) -> None:
        """One service's records of the client, a JSON object as the BFF collected it."""
        job = self._job(principal, export_id)
        if name not in PARTS:
            raise not_found("not_found")
        self._require_status(job, COLLECTING)
        if len(data) > self.s.client_export_part_max_bytes:
            raise ProblemError(413, "part_too_large", "Part too large")
        if not isinstance(_json_or_none(data), dict):
            raise ProblemError(400, "validation_failed", "A part is a JSON object")
        self.store.put_part(job["firmId"], job["id"], name, data)
        job["parts"] = sorted({*job["parts"], name})
        self._save(job)

    def build(self, principal: Principal, export_id: str) -> dict[str, Any]:
        """Hands a collected export to the worker; every part must be there."""
        job = self._job(principal, export_id)
        self._require_status(job, COLLECTING)
        missing = [name for name in PARTS if name not in job["parts"]]
        if missing:
            raise ProblemError(409, "parts_missing", "Parts missing", extra={"missing": missing})
        job["status"] = BUILDING
        self._save(job)
        return view(job)

    def cancel(self, principal: Principal, export_id: str) -> None:
        """The BFF could not collect every part: the export fails and its parts are deleted."""
        job = self._job(principal, export_id)
        self._require_status(job, COLLECTING)
        self.store.remove(job["firmId"], job["id"])
        job["status"], job["failure"] = FAILED, "collect_failed"
        self._save(job)

    def link(self, principal: Principal, export_id: str) -> dict[str, Any]:
        """A pre-signed GET of the zip, valid ``client_export_link_ttl`` seconds; each one is a
        recorded decision."""
        job = self._job(principal, export_id)
        self._require_status(job, READY)
        ttl = self.s.client_export_link_ttl
        name = f"client-export-{job['readyAt'][:10]}.zip"
        url = self.store.storage.presign_get(
            self.store.zip_key(job["firmId"], job["id"]), ttl, name
        )
        log.info("client export link issued", extra=ctx(exportId=job["id"]))
        expires = stamp(self._now() + timedelta(seconds=ttl))
        return {"url": url, "expiresInSeconds": ttl, "expiresAt": expires}

    # helpers -------------------------------------------------------------------------------------
    @staticmethod
    def _require_status(job: dict[str, Any], status: str) -> None:
        if job["status"] != status:
            raise ProblemError(409, f"export_{job['status']}", "Export not in that state")

    def _save(self, job: dict[str, Any]) -> None:
        job["updatedAt"] = stamp(self._now())
        self.store.save(job)


def _is_uuid(value: str) -> bool:
    try:
        return str(uuid.UUID(value)) == value.lower()
    except ValueError:
        return False


def _json_or_none(data: bytes) -> Any:
    try:
        return json.loads(data)
    except (ValueError, UnicodeDecodeError):
        return None
