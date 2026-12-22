"""Journal import routes (AF41, flag ``firm.journal_import``, needs ``firm.files`` and
``firm.bookkeeping_bridges``): the per-client account mapping and the two-step import of a
``taxfiller.journal.v1`` CSV. The controller authenticates, validates and sets the headers;
:class:`JournalImportService` decides. Off for the firm, or for a portal contact, every route is
404. The CSV is the request body (``text/csv``); client and entity travel in the query."""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from anyio import to_thread
from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from docscan.api.principal import authenticate
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found

from .journal import JournalImportService
from .journal_csv import MAX_BYTES
from .journal_model import MAX_LABEL, MAX_MAPPING_ROWS

router = APIRouter(prefix="/v1/bookkeeping", tags=["bookkeeping"])
NO_STORE = {"Cache-Control": "private, no-store"}
CSV_TYPES = frozenset({"text/csv"})
IMPORT_PATH = "/journal-imports/{import_id}"


class MappingRow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: str = Field(alias="sourceAccount", min_length=1, max_length=32)
    target: str = Field(alias="targetAccount", min_length=1, max_length=32)
    label: str | None = Field(default=None, max_length=MAX_LABEL)


class MappingPut(BaseModel):
    """The whole mapping: every row the client's accounts map by; rows not listed are dropped."""

    model_config = ConfigDict(extra="forbid")

    rows: list[MappingRow] = Field(max_length=MAX_MAPPING_ROWS)


class ClientParams(BaseModel):
    """The client group (required) and one of its entities (optional)."""

    model_config = ConfigDict(extra="forbid")

    client: uuid.UUID
    entity: uuid.UUID | None = None


class ListParams(ClientParams):
    cursor: str | None = Field(default=None, max_length=200)
    limit: int = Field(default=50, ge=1, le=100)


class PageParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cursor: str | None = Field(default=None, max_length=200)
    limit: int = Field(default=100, ge=1, le=500)


def _service(request: Request) -> JournalImportService:
    files = getattr(request.app.state.c, "files", None)
    service: JournalImportService | None = getattr(files, "journal", None)
    if service is None:
        raise not_found("not_found")
    return service


Auth = Annotated[Principal, Depends(authenticate)]
Journal = Annotated[JournalImportService, Depends(_service)]
IfMatch = Annotated[str | None, Header(alias="If-Match")]


def _key(params: ClientParams) -> tuple[str, str | None]:
    return str(params.client), str(params.entity) if params.entity else None


def _mapping(saved: dict[str, Any]) -> JSONResponse:
    return JSONResponse(saved, headers={**NO_STORE, "ETag": f'"{saved["version"]}"'})


async def _csv_body(request: Request) -> bytes:
    """The CSV, never more than the parser's limit (413 before it is read when declared)."""
    media = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if media not in CSV_TYPES:
        raise ProblemError(415, "unsupported_content_type", "Send the journal as text/csv")
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BYTES:
        raise ProblemError(413, "file_too_large", "The file is too large")
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > MAX_BYTES:
            raise ProblemError(413, "file_too_large", "The file is too large")
    return bytes(data)


@router.get("/account-mapping")
def get_mapping(p: Auth, svc: Journal, params: Annotated[ClientParams, Query()]) -> JSONResponse:
    client, entity = _key(params)
    return _mapping(svc.get_mapping(p, client, entity))


@router.put("/account-mapping")
def put_mapping(
    body: MappingPut,
    p: Auth,
    svc: Journal,
    params: Annotated[ClientParams, Query()],
    if_match: IfMatch = None,
) -> JSONResponse:
    rows = [r.model_dump(by_alias=True) for r in body.rows]
    return _mapping(svc.put_mapping(p, _key(params), rows, if_match))


@router.post(
    "/journal-imports",
    status_code=201,
    openapi_extra={
        "requestBody": {"required": True, "content": {"text/csv": {"schema": {"type": "string"}}}}
    },
)
async def preview_import(
    request: Request, p: Auth, svc: Journal, params: Annotated[ClientParams, Query()]
) -> JSONResponse:
    data = await _csv_body(request)
    found = await to_thread.run_sync(svc.preview, p, _key(params), data)
    return JSONResponse(found, status_code=201, headers=NO_STORE)


@router.get("/journal-imports")
def list_imports(
    p: Auth, svc: Journal, response: Response, params: Annotated[ListParams, Query()]
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return svc.list(p, _key(params), (params.cursor, params.limit))


@router.get(IMPORT_PATH)
def get_import(import_id: str, p: Auth, svc: Journal, response: Response) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return svc.get(p, import_id)


@router.get(IMPORT_PATH + "/lines")
def import_lines(
    import_id: str,
    p: Auth,
    svc: Journal,
    response: Response,
    page: Annotated[PageParams, Query()],
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return svc.lines(p, import_id, (page.cursor, page.limit))


@router.post(IMPORT_PATH + "/confirm")
def confirm_import(import_id: str, p: Auth, svc: Journal, response: Response) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return svc.confirm(p, import_id)


@router.delete(IMPORT_PATH, status_code=204)
def delete_import(import_id: str, p: Auth, svc: Journal) -> Response:
    svc.delete(p, import_id)
    return Response(status_code=204)
