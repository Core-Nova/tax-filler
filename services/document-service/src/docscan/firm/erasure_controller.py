"""``/v1/entity-retention``: retention and deletion per entity of a client (AF28, flag
``firm.data_protection``). The controller authenticates, validates and sets headers;
:class:`EntityRetentionService` decides."""

from __future__ import annotations

import uuid
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from docscan.api.principal import authenticate
from docscan.models.principal import Principal
from docscan.schemas.problems import not_found

from .erasure import EntityRetentionService

router = APIRouter(prefix="/v1/entity-retention", tags=["entity-retention"])
NO_STORE = {"Cache-Control": "private, no-store"}


class RetentionPut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    clientId: uuid.UUID
    closedOn: date | None = None
    keepYears: Annotated[int | None, Field(ge=0, le=100)] = None
    legalHold: bool = False


class ErasureRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    clientId: uuid.UUID
    dryRun: bool = True  # the safe default: a run deletes only when asked to in so many words


def _service(request: Request) -> EntityRetentionService:
    files = getattr(request.app.state.c, "files", None)
    service: EntityRetentionService | None = getattr(files, "entity_retention", None)
    if service is None:
        raise not_found("not_found")
    return service


Auth = Annotated[Principal, Depends(authenticate)]
Service = Annotated[EntityRetentionService, Depends(_service)]
ClientQuery = Annotated[uuid.UUID, Query(alias="client")]


@router.get("")
def list_settings(p: Auth, svc: Service, response: Response, client: ClientQuery) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return svc.list(p, str(client))


IfMatch = Annotated[str | None, Header(alias="If-Match")]


@router.put("/{entity_id}")
def put_setting(
    entity_id: uuid.UUID, body: RetentionPut, p: Auth, svc: Service, if_match: IfMatch = None
) -> JSONResponse:
    values = {
        "client_id": str(body.clientId),
        "closed_on": body.closedOn,
        "keep_years": body.keepYears,
        "legal_hold": body.legalHold,
    }
    saved = svc.put(p, str(entity_id), values, if_match)
    return JSONResponse(saved, headers={**NO_STORE, "ETag": f'"{saved["version"]}"'})


@router.post("/{entity_id}/erasures", status_code=200)
def erasure(
    entity_id: uuid.UUID, body: ErasureRequest, p: Auth, svc: Service, response: Response
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    if body.dryRun:
        return svc.plan(p, str(body.clientId), str(entity_id))
    response.status_code = 201
    return svc.erase(p, str(body.clientId), str(entity_id))


@router.get("/{entity_id}/erasures")
def list_erasures(
    entity_id: uuid.UUID, p: Auth, svc: Service, response: Response, client: ClientQuery
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return svc.runs(p, str(client), str(entity_id))
