"""``GET /v1/users/me/export``: the caller's documents with a pre-signed link to each original
(the use case is :class:`docscan.services.export.ExportService`)."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response

from docscan.clients.tokens import InvalidTokenError
from docscan.logs import actor_var
from docscan.models.principal import Principal
from docscan.schemas.problems import unauthenticated
from docscan.services.export import ExportService


def _principal(request: Request) -> Principal:
    """The caller, from the bearer token (same rules as the other endpoints)."""
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise unauthenticated()
    try:
        who: Principal = request.app.state.c.verifier.verify(token.strip())
    except InvalidTokenError:
        raise unauthenticated("invalid_token") from None
    actor_var.set(who.audit_actor)
    request.state.actor = who.audit_actor
    return who


router = APIRouter()


@router.get("/users/me/export")
def export_my_data(
    request: Request, response: Response, who: Annotated[Principal, Depends(_principal)]
) -> dict[str, Any]:
    c = request.app.state.c
    response.headers["Cache-Control"] = "no-store"
    objects = c.service.objects
    return ExportService(c.db, c.storage, c.settings.export_url_ttl, c.audit, objects).export(who)
