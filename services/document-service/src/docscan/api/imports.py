"""``/v1/imports/broker-csv`` (K19, flag ``documents.broker_csv``): a trade list in our own neutral
CSV layout becomes one ``broker_statement`` document per row (the use case is
:class:`docscan.services.broker_import.BrokerImportService`), and the header-only template file."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import JSONResponse

from docscan.models.principal import Principal
from docscan.pipeline.brokercsv import MAX_BYTES, template
from docscan.schemas.problems import ProblemError, not_found
from docscan.services.broker_import import BrokerImportService

from .principal import authenticate

router = APIRouter(prefix="/v1/imports")
Auth = Annotated[Principal, Depends(authenticate)]
CSV_TYPES = frozenset({"text/csv"})
NO_STORE = {"Cache-Control": "private, no-store"}
TEMPLATE_NAME = "taxfiller-trades-template.csv"


def _service(request: Request) -> BrokerImportService:
    service: BrokerImportService | None = getattr(request.app.state.c, "broker", None)
    if service is None:
        raise not_found("not_found")
    return service


Broker = Annotated[BrokerImportService, Depends(_service)]


async def _csv_body(request: Request) -> bytes:
    """The CSV, never more than the parser's limit (413 before it is read when declared)."""
    media = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if media not in CSV_TYPES:
        raise ProblemError(415, "unsupported_content_type", "Send the trades as text/csv")
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BYTES:
        raise ProblemError(413, "file_too_large", "The file is too large")
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > MAX_BYTES:
            raise ProblemError(413, "file_too_large", "The file is too large")
    return bytes(data)


@router.post(
    "/broker-csv",
    status_code=201,
    openapi_extra={
        "requestBody": {"required": True, "content": {"text/csv": {"schema": {"type": "string"}}}}
    },
)
async def import_broker_csv(
    request: Request,
    p: Auth,
    svc: Broker,
    case_id: Annotated[str, Query(alias="caseId", min_length=1, max_length=64)],
    tax_year: Annotated[int, Query(alias="taxYear", ge=2000, le=2100)],
) -> JSONResponse:
    svc.require_enabled(p)  # off: 404 before the body is read
    data = await _csv_body(request)
    found: dict[str, Any] = await svc.import_csv(p, case_id, tax_year, data)
    return JSONResponse(found, status_code=201, headers=NO_STORE)


@router.get("/broker-csv/template", openapi_extra={"security": []})
def broker_csv_template() -> Response:
    """The column names only: no data, so no token is asked for."""
    return Response(
        template(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{TEMPLATE_NAME}"',
            "Cache-Control": "public, max-age=3600",
            "X-Content-Type-Options": "nosniff",
        },
    )
