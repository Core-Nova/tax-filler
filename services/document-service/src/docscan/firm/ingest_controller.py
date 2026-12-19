"""``POST /v1/internal/firm-files`` (AF14a, P06): conversation-service files an e-mail attachment.
A service call, not a person's: the token is a client-credentials token for this service with the
scope ``files:ingest`` (``docscan.api.principal.service_call``); listed in
contracts/service-calls.yaml. The bytes are the body; the name travels in a header,
percent-encoded (never in a URL or an access log)."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Annotated, Any
from urllib.parse import unquote

from anyio import to_thread
from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from docscan.api.principal import service_call
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found

from .ingest import Ingest, IngestService

router = APIRouter(prefix="/v1/internal", tags=["internal"])
INGEST_SCOPE = "files:ingest"
NAME_HEADER_MAX = 1000  # characters of the percent-encoded name


class PlaceBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    firmId: uuid.UUID
    clientId: uuid.UUID
    entityId: uuid.UUID | None = None


class IngestParams(BaseModel):
    firmId: uuid.UUID
    clientId: uuid.UUID | None = None
    entityId: uuid.UUID | None = None
    year: int | None = Field(default=None, ge=2000, le=2100)


def _ingest(request: Request) -> IngestService:
    files = getattr(request.app.state.c, "files", None)
    service: IngestService | None = getattr(files, "ingest", None)
    if service is None:
        raise not_found("not_found")
    return service


@dataclass(frozen=True)
class IngestHeaders:
    key: uuid.UUID
    name: str


def _headers(
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key")],
    file_name: Annotated[str, Header(alias="X-File-Name", max_length=NAME_HEADER_MAX)],
) -> IngestHeaders:
    try:
        key = uuid.UUID(idempotency_key)
    except ValueError:
        raise ProblemError(400, "invalid_idempotency_key", "Idempotency-Key is a UUID") from None
    return IngestHeaders(key, _name(file_name))


ServiceCaller = Annotated[Principal, Depends(service_call(INGEST_SCOPE))]
Ingesting = Annotated[IngestService, Depends(_ingest)]
Headers = Annotated[IngestHeaders, Depends(_headers)]


async def _body(request: Request, limit: int) -> bytes:
    """The request body, never more than ``limit`` bytes (413 before it is read when declared)."""
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > limit:
        raise ProblemError(413, "file_too_large", "The file is too large")
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > limit:
            raise ProblemError(413, "file_too_large", "The file is too large")
    return bytes(data)


def _name(raw: str) -> str:
    name = unquote(raw, errors="strict").strip()
    if not name or len(name) > 200 or any(ord(c) < 32 for c in name):
        raise ProblemError(400, "invalid_file_name", "The file name is not valid")
    return name


@router.post(
    "/firm-files",
    status_code=201,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/octet-stream": {"schema": {"type": "string", "format": "binary"}}
            },
        }
    },
)
async def ingest_file(
    request: Request,
    caller: ServiceCaller,
    service: Ingesting,
    params: Annotated[IngestParams, Query()],
    headers: Headers,
) -> JSONResponse:
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    data = await _body(request, service.files.s.max_bytes)
    ingest = Ingest(
        firm=str(params.firmId),
        key=headers.key,
        name=headers.name,
        content_type=content_type,
        data=data,
        client=str(params.clientId) if params.clientId else None,
        entity=str(params.entityId) if params.entityId else None,
        year=params.year,
        actor=caller.audit_actor,
    )
    row, created = await to_thread.run_sync(service.ingest, ingest)
    if row["client_id"] is not None:
        await service.files.announce(caller, row)
    body = {
        "fileId": str(row["id"]),
        "status": row["status"],
        "clientId": str(row["client_id"]) if row["client_id"] else None,
        "mimeType": row["content_type"],
        "sizeBytes": row["size"],
        "created": created,
    }
    return JSONResponse(body, status_code=201 if created else 200)


@router.post("/firm-files/{file_id}/file")
async def place_file(
    file_id: str, body: PlaceBody, caller: ServiceCaller, service: Ingesting
) -> dict[str, Any]:
    """The e-mail's thread was filed to a client: the files this service ingested for it follow."""
    row = await to_thread.run_sync(
        service.place,
        str(body.firmId),
        file_id,
        str(body.clientId),
        str(body.entityId) if body.entityId else None,
        caller.audit_actor,
    )
    await service.files.announce(caller, row)
    return {
        "fileId": str(row["id"]),
        "status": row["status"],
        "clientId": str(row["client_id"]),
        "mimeType": row["content_type"],
        "sizeBytes": row["size"],
        "created": False,
    }
