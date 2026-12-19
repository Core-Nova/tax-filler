"""``/v1/client-exports``: a client's data export (AF28, flag ``firm.data_protection``). The
controller authenticates, validates and sets headers; :class:`ClientExportService` decides."""

from __future__ import annotations

import uuid
from typing import Annotated, Any, Literal

from anyio import to_thread
from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict

from docscan.api.principal import authenticate
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found

from .export import ClientExportService

router = APIRouter(prefix="/v1/client-exports", tags=["client-exports"])
NO_STORE = {"Cache-Control": "private, no-store"}


class ExportCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    clientId: uuid.UUID
    purpose: Literal["export", "handover"] = "export"


def _service(request: Request) -> ClientExportService:
    files = getattr(request.app.state.c, "files", None)
    exports: ClientExportService | None = getattr(files, "exports", None)
    if exports is None:
        raise not_found("not_found")
    return exports


Auth = Annotated[Principal, Depends(authenticate)]
Exports = Annotated[ClientExportService, Depends(_service)]


@router.post("", status_code=201)
def create_export(
    body: ExportCreate, p: Auth, exports: Exports, response: Response
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return exports.create(p, str(body.clientId), body.purpose)


@router.get("")
def list_exports(
    p: Auth, exports: Exports, response: Response, client: Annotated[uuid.UUID, Query()]
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return exports.list(p, str(client))


@router.get("/{export_id}")
def get_export(export_id: str, p: Auth, exports: Exports, response: Response) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return exports.get(p, export_id)


PART_BODY = {
    "requestBody": {
        "required": True,
        "content": {"application/json": {"schema": {"type": "object"}}},
    }
}


@router.put("/{export_id}/parts/{name}", status_code=204, openapi_extra=PART_BODY)
async def put_part(
    export_id: str, name: str, request: Request, p: Auth, exports: Exports
) -> Response:
    limit = exports.s.client_export_part_max_bytes
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > limit:
        raise ProblemError(413, "part_too_large", "Part too large")
    data = await request.body()
    # the decision record is published from a worker thread (DecisionAuditor), like a sync route
    await to_thread.run_sync(exports.put_part, p, export_id, name, data)
    return Response(status_code=204, headers=NO_STORE)


@router.post("/{export_id}/build", status_code=202)
def build_export(export_id: str, p: Auth, exports: Exports, response: Response) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return exports.build(p, export_id)


@router.delete("/{export_id}", status_code=204)
def cancel_export(export_id: str, p: Auth, exports: Exports) -> Response:
    exports.cancel(p, export_id)
    return Response(status_code=204, headers=NO_STORE)


@router.post("/{export_id}/link")
def export_link(export_id: str, p: Auth, exports: Exports, response: Response) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return exports.link(p, export_id)
