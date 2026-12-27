"""``/v1/files``: firm files (AX11), the record pattern over HTTP. The controller authenticates,
validates the body and sets the headers (``ETag``, ``Location``); :class:`FileService` decides.
Behind the flag ``firm.files`` (targeting key: the firm): off, every route answers 404."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Annotated, Any, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Header, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from docscan.api.principal import authenticate
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found
from docscan.schemas.records import decode_cursor, etag

from .model import DOC_STATUSES, DOC_TYPE_PATTERN, KINDS, PERIOD_PATTERN, SOURCES, FileQuery
from .service import FileService

router = APIRouter(prefix="/v1/files", tags=["files"])

Kind = Literal[KINDS]  # type: ignore[valid-type]
Source = Literal[SOURCES]  # type: ignore[valid-type]
DocStatus = Literal[DOC_STATUSES]  # type: ignore[valid-type]
DocTypeKey = Annotated[str, Field(pattern=DOC_TYPE_PATTERN)]
# TX21: asks for what is in a paper with special data by name (docscan.firm.special)
Show = Annotated[Literal["special"] | None, Query()]
NO_STORE = {"Cache-Control": "private, no-store"}


class FileCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    clientId: uuid.UUID
    entityId: uuid.UUID | None = None
    year: int = Field(ge=2000, le=2100)
    kind: Kind | None = None
    # TX21: a type of GET /v1/document-types
    doc_type: DocTypeKey | None = Field(default=None, alias="docType")
    period: str | None = Field(default=None, max_length=20)
    name: str = Field(min_length=1, max_length=200)
    contentType: str = Field(min_length=1, max_length=100)
    size: int = Field(ge=1)
    source: Source | None = None
    shared: bool | None = None
    note: str | None = Field(default=None, max_length=500)
    requestId: uuid.UUID | None = None
    requestItemId: uuid.UUID | None = None


class FilePatch(BaseModel):
    """Merge patch of the fields that move or rename a file; ``null`` removes an optional one."""

    clientId: uuid.UUID | None = None
    entityId: uuid.UUID | None = None
    year: int | None = Field(default=None, ge=2000, le=2100)
    kind: Kind | None = None
    period: str | None = Field(default=None, max_length=20)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    note: str | None = Field(default=None, max_length=500)
    shared: bool | None = None
    docStatus: DocStatus | None = None
    # TX21: a type of GET /v1/document-types
    doc_type: DocTypeKey | None = Field(default=None, alias="docType")


class TransitionRequest(BaseModel):
    to: str = Field(min_length=1, max_length=40)
    input: dict[str, Any] | None = None


def _service(request: Request) -> FileService:
    service: FileService | None = getattr(request.app.state.c, "files", None)
    if service is None:
        raise not_found("not_found")
    return service


Auth = Annotated[Principal, Depends(authenticate)]
Files = Annotated[FileService, Depends(_service)]


@dataclass(frozen=True)
class Call:
    """Who calls and the use cases they call."""

    p: Principal
    files: FileService


def _call(p: Auth, files: Files) -> Call:
    return Call(p, files)


Caller = Annotated[Call, Depends(_call)]
IfMatch = Annotated[str | None, Header(alias="If-Match")]


def _with_etag(response: Response, record: dict[str, Any]) -> dict[str, Any]:
    response.headers["ETag"] = etag(record["version"])
    response.headers.update(NO_STORE)
    return record


class ListParams(BaseModel):
    """Filters of a list: client group, entity, folder (year, kind), status keys (comma
    separated), a part of the name, the bin (``deleted``), paging."""

    model_config = ConfigDict(extra="forbid")

    client: uuid.UUID | None = None
    entity: uuid.UUID | None = None
    year: int | None = Field(default=None, ge=2000, le=2100)
    kind: Kind | None = None
    status: str | None = Field(default=None, max_length=200)
    q: str | None = Field(default=None, max_length=200)
    deleted: bool = False
    period: str | None = Field(default=None, pattern=PERIOD_PATTERN)
    docStatus: DocStatus | None = None
    source: Source | None = None
    new: bool = False
    limit: int = Field(default=50, ge=1, le=100)
    cursor: str | None = Field(default=None, max_length=200)

    def query(self) -> FileQuery:
        return FileQuery(
            client=str(self.client) if self.client else None,
            entity=str(self.entity) if self.entity else None,
            year=self.year,
            kind=self.kind,
            statuses=tuple(s for s in (self.status or "").split(",") if s),
            text=self.q.strip() if self.q and self.q.strip() else None,
            deleted=self.deleted,
            after=decode_cursor(self.cursor),
            period=self.period,
            doc_status=self.docStatus,
            source=self.source,
            only_new=self.new,
        )


@router.get("")
def list_files(p: Auth, files: Files, params: Annotated[ListParams, Query()]) -> dict[str, Any]:
    return files.list(p, params.query(), params.limit)


@router.post("", status_code=201)
def create_file(
    body: FileCreate,
    p: Auth,
    files: Files,
    response: Response,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key")],
) -> dict[str, Any]:
    try:
        key = uuid.UUID(idempotency_key)
    except ValueError:
        raise ProblemError(400, "invalid_idempotency_key", "Idempotency-Key is a UUID") from None
    record = files.create(p, body.model_dump(mode="json", exclude_none=True, by_alias=True), key)
    response.headers["Location"] = f"/v1/files/{record['id']}"
    return _with_etag(response, record)


@router.get("/{file_id}")
def get_file(
    file_id: str, p: Auth, files: Files, response: Response, show: Show = None
) -> dict[str, Any]:
    return _with_etag(response, files.get(p, file_id, show))


@router.patch("/{file_id}")
def edit_file(
    file_id: str, body: FilePatch, call: Caller, response: Response, if_match: IfMatch = None
) -> dict[str, Any]:
    patch = body.model_dump(mode="json", exclude_unset=True, by_alias=True)
    return _with_etag(response, call.files.edit(call.p, file_id, if_match, patch))


@router.delete("/{file_id}", status_code=204)
def delete_file(file_id: str, call: Caller, if_match: IfMatch = None) -> Response:
    call.files.delete(call.p, file_id, if_match)
    return Response(status_code=204)


@router.post("/{file_id}/complete")
async def complete_file(
    file_id: str, p: Auth, files: Files, response: Response, later: BackgroundTasks
) -> dict[str, Any]:
    """The upload is checked and accepted now; the sorting rules (AF12) run after the answer."""
    record = await files.complete(p, file_id)
    if files.sorting_due(record):
        later.add_task(files.sort_after_upload, p, file_id)
    return _with_etag(response, record)


@router.post("/{file_id}/transitions")
def transition_file(
    file_id: str,
    body: TransitionRequest,
    call: Caller,
    response: Response,
    if_match: IfMatch = None,
) -> dict[str, Any]:
    request = body.model_dump(mode="json")
    return _with_etag(response, call.files.transition(call.p, file_id, if_match, request))


@router.get("/{file_id}/history")
def file_history(
    file_id: str,
    p: Auth,
    files: Files,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: Annotated[str | None, Query(max_length=200)] = None,
) -> dict[str, Any]:
    return files.history(p, file_id, cursor, limit)


@router.get("/{file_id}/content")
def file_content(file_id: str, p: Auth, files: Files, show: Show = None) -> Response:
    data, row = files.content(p, file_id, show)
    return Response(
        data,
        media_type=row["content_type"],
        headers={
            **NO_STORE,
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": "attachment",
        },
    )
