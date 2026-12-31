"""The document store use cases beyond the files themselves (AF11): restore from the bin, versions
of a file (new upload, list, download of an older one), the last-visit marker and the confidential
mark (V23).

Every read and change goes through ``FileService.visible`` first: the same decision, the same
decision record (``audit.decision.v1`` with ``firmId``), 404 for what the caller may not know.
Versions are for the firm's members; a portal contact sees the file, never its history.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from typing import Any

from anyio import to_thread

from docscan.clients.storage import ObjectMissingError, Storage
from docscan.config import Settings
from docscan.logs import ctx
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found
from docscan.schemas.records import require_unlocked, require_version

from .access import READ, WRITE, is_contact
from .mapper import lock_of
from .model import AML_EVIDENCE, REJECTED, UPLOADING, Activity
from .service import FileService
from .store_repository import StoreRepository
from .upload import creation_problem, inspect

log = logging.getLogger("docscan.firm.store")


def _iso(value: datetime | None) -> str | None:
    return value.isoformat().replace("+00:00", "Z") if value is not None else None


def version_view(file_id: str, number: int, row: dict[str, Any], current: bool) -> dict[str, Any]:
    """One version of a file. Names and sizes only (never a note or content)."""
    out: dict[str, Any] = {
        "number": number,
        "current": current,
        "name": row["name"],
        "contentType": row["content_type"],
        "size": row["size"],
        "uploadedBy": row.get("uploaded_by"),
        "createdAt": _iso(row.get("created_at")),
        "links": {"content": f"/v1/files/{file_id}/versions/{number}/content"},
    }
    if row.get("page_count") is not None:
        out["pageCount"] = row["page_count"]
    return {k: v for k, v in out.items() if v is not None}


class StoreService:
    def __init__(
        self, settings: Settings, files: FileService, repo: StoreRepository, storage: Storage
    ):
        self.s, self.files, self.repo, self.storage = settings, files, repo, storage

    def _member_row(self, principal: Principal, file_id: str, action: str) -> dict[str, Any]:
        """A portal contact never reaches versions, the visit marker or restore: 404."""
        if is_contact(principal):
            self.files.access.firm_of(principal)
            raise not_found("not_found")
        return self.files.visible(principal, file_id, action)

    # ---------------------------------------------------------------- restore
    def restore(self, principal: Principal, file_id: str, if_match: str | None) -> dict[str, Any]:
        """Out of the bin, back into its folder; 409 ``transition_not_allowed`` for a file that is
        not in the bin. The file keeps its status, visibility and place."""
        row = self._member_row(principal, file_id, WRITE)
        if row["deleted_at"] is None:
            raise ProblemError(409, "transition_not_allowed", "The file is not in the bin")
        require_version(if_match, row["version"])
        line = Activity(principal.audit_actor, "restored")
        saved = self.files.save(row, {"deleted_at": None}, [line])
        self.files.announce_from_thread(principal, saved)
        log.info("firm file restored", extra=ctx(fileId=str(row["id"])))
        return self.files.view(principal, saved)

    # ---------------------------------------------------------------- confidential mark, V23
    def mark_confidential(
        self, principal: Principal, file_id: str, reason: str, if_match: str | None
    ) -> dict[str, Any]:
        """V23, no tipping-off (ЗМИП чл. 80 [verify]): the file never reaches a portal contact and
        is left out of the client export; it is unshared too (unmarking does not share it again).
        ``aml_evidence`` outranks ``firm``: marking again may raise the reason, never lower it. It
        also puts the file on hold (``docscan.firm.evidence``), anew each time it is asked for, and
        provisionally until compliance-service confirms the reference.
        Idempotent, so ``If-Match`` is optional (checked when given). Any state, bin and lock
        included: confidentiality changes no content."""
        row = self._member_row(principal, file_id, WRITE)
        if if_match is not None:
            require_version(if_match, row["version"])
        wanted = AML_EVIDENCE if AML_EVIDENCE in (row["confidential_reason"], reason) else reason
        if row["confidential"] and row["confidential_reason"] == wanted and not row["shared"]:
            return self.files.view(principal, self._marked_again(row, reason))
        changes = {"confidential": True, "confidential_reason": wanted, "shared": False}
        if reason == AML_EVIDENCE:
            now = datetime.now(UTC)
            changes |= {"aml_evidence_at": now, "aml_released_at": None, "aml_unconfirmed": True}
        names = ("confidential", "shared") if row["shared"] else ("confidential",)
        line = Activity(principal.audit_actor, "edited", changes=names)
        saved = self.files.save(row, changes, [line])
        log.info("firm file confidential", extra=ctx(fileId=str(row["id"]), reason=wanted))
        return self.files.view(principal, saved)

    def _marked_again(self, row: dict[str, Any], reason: str) -> dict[str, Any]:
        if reason != AML_EVIDENCE:
            return row
        if not self.repo.evidence_marked_again(str(row["firm_id"]), row["id"]):
            raise not_found("not_found")  # deleted meanwhile: there is no evidence to attach
        return {**row, "aml_released_at": None}

    def unmark_confidential(
        self, principal: Principal, file_id: str, if_match: str | None
    ) -> dict[str, Any]:
        """Takes a member's mark away (``If-Match`` required); the file stays unshared. A file
        attached to an AML file stays confidential: 409 ``confidential_evidence``."""
        row = self._member_row(principal, file_id, WRITE)
        require_version(if_match, row["version"])
        if not row["confidential"]:
            return self.files.view(principal, row)
        if row["confidential_reason"] == AML_EVIDENCE:
            raise ProblemError(
                409, "confidential_evidence", "Evidence of an AML file stays confidential"
            )
        changes = {"confidential": False, "confidential_reason": None}
        line = Activity(principal.audit_actor, "edited", changes=("confidential",))
        saved = self.files.save(row, changes, [line])
        log.info("firm file no longer confidential", extra=ctx(fileId=str(row["id"])))
        return self.files.view(principal, saved)

    # ---------------------------------------------------------------- versions
    def versions(self, principal: Principal, file_id: str) -> dict[str, Any]:
        """The current version first, then the replaced ones, newest first."""
        row = self._member_row(principal, file_id, READ)
        firm = str(row["firm_id"])
        current = {
            **row,
            "uploaded_by": row["revision_by"] or row["uploaded_by"],
            "created_at": row["revision_at"] or row["created_at"],
        }
        items = [version_view(str(row["id"]), row["revision"], current, True)]
        items.extend(
            version_view(str(row["id"]), old["number"], old, False)
            for old in self.repo.versions(firm, row["id"])
        )
        return {"items": items}

    def start_version(
        self, principal: Principal, file_id: str, body: dict[str, Any]
    ) -> dict[str, Any]:
        """A new version of a file: a pre-signed PUT for it. The file keeps showing its current
        version until ``complete_version`` accepts the bytes."""
        row = self._member_row(principal, file_id, WRITE)
        if row["deleted_at"] is not None or row["status"] in (UPLOADING, REJECTED):
            raise ProblemError(409, "transition_not_allowed", "The file cannot change now")
        require_unlocked(lock_of(row))
        problem = creation_problem(self.files.uploads, {"name": row["name"], **body})
        if problem is not None:
            raise problem
        number = row["revision"] + 1
        key = self.storage.firm_file_version_key(str(row["firm_id"]), row["id"], number)
        pending = self.repo.start_version(
            str(row["firm_id"]),
            {
                "file_id": row["id"],
                "number": number,
                "name": body.get("name") or row["name"],
                "content_type": body["contentType"],
                "size": body["size"],
                "storage_key": key,
                "uploaded_by": principal.subject,
            },
        )
        expires = datetime.now(UTC) + timedelta(seconds=self.s.upload_url_ttl)
        return {
            "fileId": str(row["id"]),
            "number": number,
            "upload": {
                "uploadUrl": self.storage.presign_put(
                    key, pending["content_type"], pending["size"]
                ),
                "method": "PUT",
                "headers": {"Content-Type": pending["content_type"]},
                "expiresAt": _iso(expires),
            },
        }

    async def complete_version(
        self, principal: Principal, file_id: str, number: int
    ) -> dict[str, Any]:
        """Checks the bytes as ``complete`` does a first upload; the file then holds them (the
        earlier bytes stay as a replaced version). The file's status and kind are untouched."""
        row = await to_thread.run_sync(self._member_row, principal, file_id, WRITE)
        firm = str(row["firm_id"])
        pending = await to_thread.run_sync(self.repo.pending, firm, row["id"])
        if pending is None or pending["number"] != number:
            raise ProblemError(409, "transition_not_allowed", "No such version is waiting")
        if row["deleted_at"] is not None:
            raise ProblemError(409, "transition_not_allowed", "The file cannot change now")
        require_unlocked(lock_of(row))
        probe = {"storage_key": pending["storage_key"], "size": pending["size"],
                 "content_type": pending["content_type"], "id": row["id"]}  # fmt: skip
        pages, problem = await to_thread.run_sync(inspect, self.files.uploads, probe)
        if problem is not None:
            await to_thread.run_sync(self.repo.reject_version, firm, row["id"], number)
            await to_thread.run_sync(self.storage.delete_object, pending["storage_key"])
            raise ProblemError(problem.status, problem.code, problem.message)
        changes = {
            "storage_key": pending["storage_key"],
            "content_type": pending["content_type"],
            "size": pending["size"],
            "page_count": pages,
            "revision": number,
            "revision_by": principal.subject,
            "revision_at": datetime.now(UTC),
        }
        line = Activity(principal.audit_actor, "edited", changes=("version",))
        saved = await to_thread.run_sync(self.repo.promote, firm, row, pending, changes, line)
        if saved is None:
            raise ProblemError(409, "record_changed", "The record changed")
        log.info("firm file version added", extra=ctx(fileId=str(row["id"]), version=number))
        return await to_thread.run_sync(self.files.view, principal, saved)

    def version_content(
        self, principal: Principal, file_id: str, number: int, show: str | None = None
    ) -> tuple[bytes, dict[str, Any]]:
        """The bytes of the current or a replaced version (same decisions as reading the file:
        a paper with special data, TX21, opens with ``show``)."""
        row = self._member_row(principal, file_id, READ)
        if row["status"] in (UPLOADING, REJECTED):
            raise not_found("not_found")
        self.files.open_special(principal, row, show)
        target: dict[str, Any] | None
        if number == row["revision"]:
            target = row
        else:
            target = self.repo.version(str(row["firm_id"]), row["id"], number)
            if target is None or target["status"] != "replaced":
                raise not_found("not_found")
        try:
            return self.storage.get(target["storage_key"]), target
        except ObjectMissingError:
            raise not_found("not_found") from None

    # ---------------------------------------------------------------- last visit
    def visit(self, principal: Principal, client_id: str, entity_id: str | None) -> dict[str, Any]:
        """Marks the client's (or the entity's) documents seen now. Returns the marker it replaced,
        for 'new since' to be read against. A member only; the decision is client.read."""
        firm = self.files.access.firm_of(principal)
        if is_contact(principal):
            raise not_found("not_found")
        self.files.access.require(principal, READ, {"client": client_id, "entity": entity_id})
        now = datetime.now(UTC)
        before = self.repo.visit(firm, principal.subject, client_id, entity_id, now)
        out: dict[str, Any] = {"visitedAt": _iso(now)}
        if before is not None:
            out["previousVisitAt"] = _iso(before)
        return out
