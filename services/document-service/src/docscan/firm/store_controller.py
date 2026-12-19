"""``/v1/files`` routes of the document store (AF11): restore from the bin, versions, the
last-visit marker. Same flag (``firm.files``) and the same decisions as the files."""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from docscan.api.principal import authenticate
from docscan.models.principal import Principal
from docscan.schemas.problems import not_found
from docscan.schemas.records import etag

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


def _store(request: Request) -> StoreService:
    files = getattr(request.app.state.c, "files", None)
    store: StoreService | None = getattr(files, "store", None)
    if store is None:
        raise not_found("not_found")
    return store


Auth = Annotated[Principal, Depends(authenticate)]
Store = Annotated[StoreService, Depends(_store)]
IfMatch = Annotated[str | None, Header(alias="If-Match")]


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
def version_content(file_id: str, number: int, p: Auth, store: Store) -> Response:
    data, row = store.version_content(p, file_id, number)
    return Response(
        data,
        media_type=row["content_type"],
        headers={
            **NO_STORE,
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": "attachment",
        },
    )
