"""``/v1/documents``: upload, complete, read, page image, delete, list (the use case is
:class:`docscan.services.documents.DocumentService`)."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, Field

from docscan.models.principal import Principal
from docscan.schemas.problems import not_found

from .principal import authenticate

API_PREFIX = "/v1"

Auth = Annotated[Principal, Depends(authenticate)]

router = APIRouter(prefix=API_PREFIX)


class CreateDocument(BaseModel):
    caseId: str = Field(min_length=1, max_length=64)
    taxYear: int = Field(ge=2000, le=2100)
    typeHint: str | None = Field(default=None, max_length=64, pattern=r"^[a-z0-9_]+$")
    contentType: str = Field(min_length=1, max_length=100)
    size: int
    filename: str = Field(min_length=1, max_length=255)


@router.post("/documents", status_code=201)
def create_document(body: CreateDocument, p: Auth, request: Request) -> dict[str, Any]:
    created: dict[str, Any] = request.app.state.c.service.create(
        p,
        case_id=body.caseId,
        tax_year=body.taxYear,
        type_hint=body.typeHint,
        content_type=body.contentType,
        size=body.size,
        filename=body.filename,
    )
    return created


@router.post("/documents/{document_id}/complete", status_code=202)
async def complete_document(document_id: str, p: Auth, request: Request) -> dict[str, Any]:
    completed: dict[str, Any] = await request.app.state.c.service.complete(p, document_id)
    return completed


@router.get("/documents/{document_id}")
def get_document(document_id: str, p: Auth, request: Request) -> dict[str, Any]:
    document: dict[str, Any] = request.app.state.c.service.get(p, document_id)
    return document


@router.get("/documents/{document_id}/pages/{page}.png")
def get_page(document_id: str, page: str, p: Auth, request: Request) -> Response:
    if not page.isdigit():
        raise not_found("page_not_found")
    png = request.app.state.c.service.page_png(p, document_id, int(page))
    return Response(
        png,
        media_type="image/png",
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.get("/documents/{document_id}/text")
def get_text(document_id: str, p: Auth, request: Request, response: Response) -> dict[str, Any]:
    text: dict[str, Any] = request.app.state.c.service.text(p, document_id)
    response.headers["Cache-Control"] = "private, no-store"
    return text


@router.delete("/documents/{document_id}", status_code=204)
async def delete_document(document_id: str, p: Auth, request: Request) -> Response:
    await request.app.state.c.service.delete(p, document_id)
    return Response(status_code=204)


@router.get("/documents")
def list_documents(
    p: Auth,
    request: Request,
    case_id: Annotated[str | None, Query(alias="caseId", max_length=64)] = None,
) -> dict[str, Any]:
    return {"documents": request.app.state.c.service.list(p, case_id)}
