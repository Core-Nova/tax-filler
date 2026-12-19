"""``/v1/firm-exports``: an export of every client's firm files (AF27, flag ``firm.firm_export``).
The controller authenticates and sets headers; :class:`FirmExportService` decides."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response

from docscan.api.principal import authenticate
from docscan.models.principal import Principal
from docscan.schemas.problems import not_found

from .firm_export import FirmExportService

router = APIRouter(prefix="/v1/firm-exports", tags=["firm-exports"])
NO_STORE = {"Cache-Control": "private, no-store"}


def _service(request: Request) -> FirmExportService:
    files = getattr(request.app.state.c, "files", None)
    exports: FirmExportService | None = getattr(files, "firm_exports", None)
    if exports is None:
        raise not_found("not_found")
    return exports


Auth = Annotated[Principal, Depends(authenticate)]
Exports = Annotated[FirmExportService, Depends(_service)]


@router.post("", status_code=202)
def start_firm_export(p: Auth, exports: Exports, response: Response) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return exports.start(p)


@router.get("")
def list_firm_exports(p: Auth, exports: Exports, response: Response) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return exports.list(p)


@router.get("/{export_id}")
def get_firm_export(
    export_id: str, p: Auth, exports: Exports, response: Response
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return exports.get(p, export_id)


@router.post("/{export_id}/link")
def firm_export_link(
    export_id: str, p: Auth, exports: Exports, response: Response
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return exports.link(p, export_id)
