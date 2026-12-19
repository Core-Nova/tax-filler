"""Bookkeeping bridges routes (AF41 phase 2, flag ``firm.bookkeeping_bridges``, needs
``firm.files``): the CSV export of an imported bank statement, a client's documents index as CSV and
the SAF-T readiness check. The controller authenticates, validates and sets the headers;
:class:`BridgeService` decides. Off for the firm, or for a portal contact, every route is 404."""

from __future__ import annotations

import uuid
from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field

from docscan.api.principal import authenticate
from docscan.models.principal import Principal
from docscan.schemas.problems import not_found

from .bridges import BridgeService
from .bridges_csv import INDEX_LAYOUT, STATEMENT_LAYOUT

router = APIRouter(tags=["files", "bookkeeping"])
NO_STORE = {"Cache-Control": "private, no-store"}
CSV = "text/csv; charset=utf-8"
AMOUNT = r"^\d{1,15}(\.\d{1,2})?$"  # a decimal string, never a JSON number (no float)

Delimiter = Literal["comma", "semicolon"]
SizeClass = Literal["micro", "small", "medium", "large"]


class SaftReadinessRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    clientId: uuid.UUID
    entityId: uuid.UUID | None = None
    sizeClass: SizeClass
    vatRegistered: bool | None = None
    netSalesRevenue: str | None = Field(default=None, pattern=AMOUNT)
    taxesAndContributions: str | None = Field(default=None, pattern=AMOUNT)
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")
    asOf: date | None = None


class IndexParams(BaseModel):
    """The client (required), an entity and a year (optional), the CSV delimiter."""

    model_config = ConfigDict(extra="forbid")

    client: uuid.UUID
    entity: uuid.UUID | None = None
    year: int | None = Field(default=None, ge=2000, le=2100)
    delimiter: Delimiter = "comma"


def _service(request: Request) -> BridgeService:
    files = getattr(request.app.state.c, "files", None)
    service: BridgeService | None = getattr(files, "bridges", None)
    if service is None:
        raise not_found("not_found")
    return service


Auth = Annotated[Principal, Depends(authenticate)]
Bridges = Annotated[BridgeService, Depends(_service)]


def _csv(text: str, layout: str, name: str) -> Response:
    return Response(
        text.encode("utf-8"),
        media_type=CSV,
        headers={
            **NO_STORE,
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": f'attachment; filename="{name}"',
            "X-Export-Layout": layout,
        },
    )


@router.get("/v1/files/{file_id}/statement/export")
def export_statement(
    file_id: str, p: Auth, bridges: Bridges, delimiter: Delimiter = "comma"
) -> Response:
    text = bridges.statement_export(p, file_id, delimiter)
    return _csv(text, STATEMENT_LAYOUT, f"statement-{file_id[:8]}.csv")


@router.get("/v1/bookkeeping/files-index")
def files_index(p: Auth, bridges: Bridges, params: Annotated[IndexParams, Query()]) -> Response:
    filters = {"entity": str(params.entity) if params.entity else None, "year": params.year}
    text = bridges.files_index(p, str(params.client), filters, params.delimiter)
    return _csv(text, INDEX_LAYOUT, f"files-{str(params.client)[:8]}.csv")


@router.post("/v1/bookkeeping/saft-readiness")
def saft_readiness(
    body: SaftReadinessRequest, p: Auth, bridges: Bridges, response: Response
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    request = body.model_dump(exclude_none=True)
    request["clientId"] = str(body.clientId)
    if body.entityId:
        request["entityId"] = str(body.entityId)
    return bridges.saft_readiness(p, request)
