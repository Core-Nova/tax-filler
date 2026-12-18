"""AF14a: a file that arrives by e-mail is filed in the firm's document store by
conversation-service (a service token with the scope ``files:ingest``, P06). The firm comes from
the request: the token names no firm. The file has no client until a person files the thread (or
the sender was matched to one): it waits in ``to_sort`` and is visible to the firm's members
only. Ids, codes and counts only in logs; the name and the bytes are personal data."""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import psycopg.errors

from docscan.flags import FIRM_FILES
from docscan.logs import ctx
from docscan.schemas.problems import ProblemError, not_found
from docscan.services.uploads import ALLOWED_TYPES, name_refused

from .model import TO_SORT, Activity
from .service import FileService
from .upload import inspect

log = logging.getLogger("docscan.firm.ingest")
INGEST_NAMESPACE = uuid.UUID("0d7c5a52-8f2e-4d63-9a1b-6c0e5f6b7e14")
SOURCE = "email"


@dataclass(frozen=True)
class Ingest:
    """One attachment as conversation-service sends it. ``key`` is stable per message and part (a
    retry, or a second replica, files the same file once)."""

    firm: str
    key: uuid.UUID
    name: str
    content_type: str
    data: bytes
    client: str | None = None
    entity: str | None = None
    year: int | None = None
    actor: str = "service"


class IngestService:
    def __init__(self, files: FileService):
        self.files = files

    def enabled(self, firm: str) -> bool:
        return self.files.access.flags.enabled(FIRM_FILES, firm)

    def ingest(self, req: Ingest) -> tuple[dict[str, Any], bool]:
        """The file row and whether this call made it. Blocking: call it in a thread."""
        if not self.enabled(req.firm):
            raise not_found("not_found")
        self._check(req)
        file_id = uuid.uuid5(INGEST_NAMESPACE, f"{req.firm}:{req.key}")
        earlier = self.files.files.get(req.firm, file_id)
        if earlier is not None:
            return self._same(earlier, req), False
        key = self.files.storage.firm_file_key(req.firm, file_id)
        self.files.storage.put(key, req.data, req.content_type)
        pages = self._inspected(req, file_id, key)
        row = self._row(req, file_id, key, pages)
        try:
            created = self.files.files.insert(
                req.firm, row, Activity(req.actor, "created", to_status=TO_SORT)
            )
        except psycopg.errors.UniqueViolation:  # a concurrent call with the same key won
            current = self.files.files.get(req.firm, file_id)
            if current is None:
                raise
            return self._same(current, req), False
        log.info("firm file ingested", extra=ctx(fileId=str(file_id)))
        return created, True

    def place(
        self, firm: str, file_id: str, client: str, entity: str | None, actor: str
    ) -> dict[str, Any]:
        """The thread of an e-mail was filed to a client: its ingested file goes there (AF14a). Only
        a file this service ingested (``source`` email, made by ``actor``) with no client, or
        already at this client, moves; anything else is 404 or 409. Idempotent. Blocking."""
        if not self.enabled(firm):
            raise not_found("not_found")
        try:
            wanted = uuid.UUID(file_id)
        except ValueError:
            raise not_found("not_found") from None
        row = self.files.files.get(firm, wanted)
        if row is None or row["source"] != SOURCE or row["uploaded_by"] != actor:
            raise not_found("not_found")
        if row["deleted_at"] is not None:
            raise ProblemError(409, "transition_not_allowed", "The file is in the bin")
        if row["client_id"] is not None and str(row["client_id"]) != client:
            raise ProblemError(409, "client_set", "The file already belongs to another client")
        wanted_entity = entity or (str(row["entity_id"]) if row["entity_id"] else None)
        if (
            str(row["client_id"]) == client
            and (row["entity_id"] and str(row["entity_id"])) == wanted_entity
        ):
            return row
        changes = {"client_id": client, "entity_id": wanted_entity}
        line = Activity(actor, "edited", changes=("clientId", "entityId"))
        return self.files.save(row, changes, [line])

    def _check(self, req: Ingest) -> None:
        if req.content_type not in ALLOWED_TYPES or name_refused(req.name, req.content_type):
            raise ProblemError(422, "unsupported_content_type", "Only PDF, JPEG and PNG")
        if not req.data:
            raise ProblemError(422, "empty_file", "The file is empty")
        if len(req.data) > self.files.s.max_bytes:
            too_large = self.files.uploads.too_large()
            raise ProblemError(too_large.status, too_large.code, too_large.message)
        if req.entity is not None and req.client is None:
            raise ProblemError(422, "client_required", "An entity needs its client")

    @staticmethod
    def _same(row: dict[str, Any], req: Ingest) -> dict[str, Any]:
        """The file an earlier call with this key made; another body under it is refused."""
        if row["size"] != len(req.data) or row["content_type"] != req.content_type:
            raise ProblemError(422, "idempotency_key_reused", "The key was used for another file")
        return row

    def _inspected(self, req: Ingest, file_id: uuid.UUID, key: str) -> int:
        """The upload checks of a firm file (size, malware, magic bytes, page count); a refused file
        leaves nothing behind. 503 while the malware scan has no verdict: sent again later."""
        try:
            pages, problem = inspect(
                self.files.uploads,
                {"storage_key": key, "size": len(req.data), "content_type": req.content_type,
                 "id": file_id},
            )  # fmt: skip
        except ProblemError:
            self.files.storage.delete_object(key)
            raise
        if problem is not None:
            self.files.storage.delete_object(key)
            raise ProblemError(problem.status, problem.code, problem.message)
        return pages

    @staticmethod
    def _row(req: Ingest, file_id: uuid.UUID, key: str, pages: int) -> dict[str, Any]:
        return {
            "id": file_id,
            "client_id": req.client,
            "entity_id": req.entity,
            "year": req.year or datetime.now(UTC).year,
            "kind": None,
            "period": None,
            "name": req.name,
            "source": SOURCE,
            "status": TO_SORT,
            "content_type": req.content_type,
            "size": len(req.data),
            "page_count": pages,
            "storage_key": key,
            "shared": False,
            "note": None,
            "request_id": None,
            "request_item_id": None,
            "uploaded_by": req.actor,
        }
