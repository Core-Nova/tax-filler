"""``/v1/files/sort-queue``, ``/v1/files/{id}/sort`` and ``/v1/files/sort-keywords``: the queue of
files the
template rules could not place and the person's answer (AF12). Behind the flags ``firm.files`` and
``firm.document_sorting`` (targeting key: the firm): off, every route answers 404."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from docscan.api.principal import authenticate
from docscan.models.principal import Principal
from docscan.schemas.problems import not_found
from docscan.schemas.records import decode_cursor, etag

from .controller import DocTypeKey
from .model import KINDS, TO_SORT, FileQuery
from .service import FileService
from .sorting import SortingService

router = APIRouter(prefix="/v1/files", tags=["files", "sorting"])
Kind = Literal[KINDS]  # type: ignore[valid-type]
NO_STORE = {"Cache-Control": "private, no-store"}


class Learn(BaseModel):
    """Teach the firm a keyword for the kind chosen: a short phrase, never a number or a name."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=3, max_length=60)
    weight: float | None = Field(default=None, gt=0, le=5)


class SortBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Kind
    # TX21: also what the document is
    doc_type: DocTypeKey | None = Field(default=None, alias="docType")
    learn: Learn | None = None


class KeywordCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Kind
    text: str = Field(min_length=3, max_length=60)
    weight: float | None = Field(default=None, gt=0, le=5)


class QueueParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client: uuid.UUID | None = None
    year: int | None = Field(default=None, ge=2000, le=2100)
    limit: int = Field(default=50, ge=1, le=100)
    cursor: str | None = Field(default=None, max_length=200)


def _components(request: Request) -> Any:
    c = request.app.state.c
    if getattr(c, "files", None) is None or getattr(c.files, "sorting", None) is None:
        raise not_found("not_found")
    return c.files


Auth = Annotated[Principal, Depends(authenticate)]
Files = Annotated[FileService, Depends(_components)]


def _sorting(files: Files) -> SortingService:
    assert files.sorting is not None
    return files.sorting


Sorting = Annotated[SortingService, Depends(_sorting)]
IfMatch = Annotated[str | None, Header(alias="If-Match")]


@dataclass(frozen=True)
class Call:
    """Who calls and the use cases they call."""

    p: Principal
    sorting: SortingService


def _call(p: Auth, sorting: Sorting) -> Call:
    return Call(p, sorting)


Caller = Annotated[Call, Depends(_call)]


@router.get("/sort-queue")
def sort_queue(
    p: Auth, files: Files, sorting: Sorting, params: Annotated[QueueParams, Query()]
) -> dict[str, Any]:
    """The files waiting for a person, newest first, with the rules' best guess in
    ``data.sorting``."""
    sorting.require_enabled(p)
    query = FileQuery(
        client=str(params.client) if params.client else None,
        year=params.year,
        statuses=(TO_SORT,),
        after=decode_cursor(params.cursor),
    )
    page = files.list(p, query, params.limit)
    page["counts"] = {TO_SORT: page.get("counts", {}).get(TO_SORT, 0)}
    page.pop("folders", None)
    return page


@router.get("/sort-keywords")
def list_keywords(p: Auth, sorting: Sorting, response: Response) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return {"items": sorting.keywords(p)}


@router.post("/sort-keywords", status_code=201)
def add_keyword(
    body: KeywordCreate, p: Auth, sorting: Sorting, response: Response
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return sorting.add_keyword(p, body.model_dump(exclude_none=True))


@router.delete("/sort-keywords/{keyword_id}", status_code=204)
def remove_keyword(keyword_id: str, p: Auth, sorting: Sorting) -> Response:
    sorting.remove_keyword(p, keyword_id)
    return Response(status_code=204)


@router.post("/{file_id}/sort")
def sort_file(
    file_id: str, body: SortBody, call: Caller, response: Response, if_match: IfMatch = None
) -> dict[str, Any]:
    record = call.sorting.assign(
        call.p, file_id, if_match, body.model_dump(exclude_none=True, by_alias=True)
    )
    response.headers["ETag"] = etag(record["version"])
    response.headers.update(NO_STORE)
    return record
