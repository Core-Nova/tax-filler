"""``GET /v1/files/{id}/statement``: the normalised bank statement of a firm file (AF41). Behind the
flags ``firm.files`` and ``firm.bank_import`` (targeting key: the firm): off, 404. Members read it
with the same decision as the file itself (``client.read``); a portal contact never does (404)."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response

from docscan.api.principal import authenticate
from docscan.models.principal import Principal
from docscan.schemas.problems import not_found

from .statement import StatementService

router = APIRouter(prefix="/v1/files", tags=["files", "statement"])
NO_STORE = {"Cache-Control": "private, no-store"}


def _service(request: Request) -> StatementService:
    files = getattr(request.app.state.c, "files", None)
    service: StatementService | None = getattr(files, "statements", None)
    if service is None:
        raise not_found("not_found")
    return service


Auth = Annotated[Principal, Depends(authenticate)]
Statements = Annotated[StatementService, Depends(_service)]


@router.get("/{file_id}/statement")
def file_statement(
    file_id: str, p: Auth, statements: Statements, response: Response
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return statements.get(p, file_id)
