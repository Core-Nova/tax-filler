"""``/v1/files`` routes of the document store (AF11): restore from the bin, versions, the
last-visit marker, the confidential mark (V23). Same flag (``firm.files``) and the same decisions
as the files."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Header, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from docscan.api.principal import authenticate
from docscan.models.principal import Principal
from docscan.schemas.problems import not_found
from docscan.schemas.records import etag

from .controller import Show
from .model import CONFIDENTIAL_REASONS, MARKED
from .store import StoreService

router = APIRouter(prefix="/v1/files", tags=["files"])
NO_STORE = {"Cache-Control": "private, no-store"}


class VersionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    contentType: str = Field(min_length=1, max_length=100)
    size: int = Field(ge=1)


class VisitBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    clientId: uuid.UUID
    entityId: uuid.UUID | None = None


class ConfidentialBody(BaseModel):
    """V23: ``firm`` (a member's mark, may be taken away) or ``aml_evidence`` (attached to an
    anti-money-laundering file, stays)."""

    model_config = ConfigDict(extra="forbid")

    reason: Literal[CONFIDENTIAL_REASONS] = MARKED  # type: ignore[valid-type]


def _with_etag(response: Response, record: dict[str, Any]) -> dict[str, Any]:
    response.headers["ETag"] = etag(record["version"])
    response.headers.update(NO_STORE)
    return record


def _store(request: Request) -> StoreService:
    files = getattr(request.app.state.c, "files", None)
    store: StoreService | None = getattr(files, "store", None)
    if store is None:
        raise not_found("not_found")
    return store


Auth = Annotated[Principal, Depends(authenticate)]
Store = Annotated[StoreService, Depends(_store)]
IfMatch = Annotated[str | None, Header(alias="If-Match")]


@dataclass(frozen=True)
class StoreCall:
    """Who calls and the use cases they call."""

    p: Principal
    store: StoreService


def _call(p: Auth, store: Store) -> StoreCall:
    return StoreCall(p, store)


Caller = Annotated[StoreCall, Depends(_call)]


@router.post("/visits")
def mark_visit(body: VisitBody, p: Auth, store: Store, response: Response) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    entity = str(body.entityId) if body.entityId else None
    return store.visit(p, str(body.clientId), entity)


@router.post("/{file_id}/restore")
def restore_file(
    file_id: str, p: Auth, store: Store, response: Response, if_match: IfMatch = None
) -> dict[str, Any]:
    record = store.restore(p, file_id, if_match)
    response.headers["ETag"] = etag(record["version"])
    response.headers.update(NO_STORE)
    return record


@router.post("/{file_id}/confidential")
def mark_confidential(
    file_id: str, body: ConfidentialBody, call: Caller, response: Response, if_match: IfMatch = None
) -> dict[str, Any]:
    """V23: never to a portal contact, never in the client export."""
    record = call.store.mark_confidential(call.p, file_id, body.reason, if_match)
    return _with_etag(response, record)


@router.delete("/{file_id}/confidential")
def unmark_confidential(
    file_id: str, call: Caller, response: Response, if_match: IfMatch = None
) -> dict[str, Any]:
    return _with_etag(response, call.store.unmark_confidential(call.p, file_id, if_match))


@router.get("/{file_id}/versions")
def list_versions(file_id: str, p: Auth, store: Store, response: Response) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return store.versions(p, file_id)


@router.post("/{file_id}/versions", status_code=201)
def add_version(
    file_id: str, body: VersionCreate, p: Auth, store: Store, response: Response
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return store.start_version(p, file_id, body.model_dump(exclude_none=True))


@router.post("/{file_id}/versions/{number}/complete")
async def complete_version(
    file_id: str, number: int, p: Auth, store: Store, response: Response
) -> dict[str, Any]:
    record = await store.complete_version(p, file_id, number)
    response.headers["ETag"] = etag(record["version"])
    response.headers.update(NO_STORE)
    return record


@router.get("/{file_id}/versions/{number}/content")
def version_content(
    file_id: str, number: int, p: Auth, store: Store, show: Show = None
) -> Response:
    data, row = store.version_content(p, file_id, number, show)
    return Response(
        data,
        media_type=row["content_type"],
        headers={
            **NO_STORE,
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": "attachment",
        },
    )
