"""``GET /v1/document-types`` (TX05): the registry of document types;
:class:`docscan.services.document_types.DocumentTypeService` decides."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query, Request, Response

from docscan.firm.model import KINDS
from docscan.models.principal import Principal
from docscan.schemas.problems import not_found
from docscan.services.document_types import DocumentTypeService

from .principal import authenticate

router = APIRouter(prefix="/v1/document-types")
NO_STORE = {"Cache-Control": "private, no-store"}
Kind = Literal[KINDS]  # type: ignore[valid-type]


def _service(request: Request) -> DocumentTypeService:
    service: DocumentTypeService | None = getattr(request.app.state.c, "document_types", None)
    if service is None:
        raise not_found("not_found")
    return service


Auth = Annotated[Principal, Depends(authenticate)]
Types = Annotated[DocumentTypeService, Depends(_service)]


@router.get("")
def document_types(
    p: Auth,
    types: Types,
    response: Response,
    group: Annotated[str | None, Query(max_length=40)] = None,
    kind: Annotated[Kind | None, Query()] = None,
) -> dict[str, Any]:
    response.headers.update(NO_STORE)
    return types.page(p, group, kind)
