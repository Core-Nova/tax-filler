"""``GET /v1/record-kinds``: the record kinds' lifecycles (AF52); :class:`RecordKindService`
decides."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response

from docscan.api.principal import authenticate
from docscan.models.principal import Principal
from docscan.schemas.problems import not_found

from .kinds import RecordKindService

router = APIRouter(prefix="/v1/record-kinds", tags=["record-kinds"])
NO_STORE = {"Cache-Control": "private, no-store"}


def _service(request: Request) -> RecordKindService:
    files = getattr(request.app.state.c, "files", None)
    service: RecordKindService | None = getattr(files, "kinds", None)
    if service is None:
        raise not_found("not_found")
    return service


Auth = Annotated[Principal, Depends(authenticate)]
Kinds = Annotated[RecordKindService, Depends(_service)]


@router.get("")
def record_kinds(p: Auth, kinds: Kinds, response: Response) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return kinds.page(p)
