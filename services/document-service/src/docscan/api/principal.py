"""The bearer token of a request as a :class:`Principal` (401 without a valid one)."""

from __future__ import annotations

from fastapi import Request

from .auth import InvalidTokenError, Principal
from .logs import actor_var
from .problems import unauthenticated


def authenticate(request: Request) -> Principal:
    """Verifies ``Authorization: Bearer`` with the app's verifier; sets the log actor."""
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise unauthenticated()
    try:
        p = request.app.state.c.verifier.verify(token.strip())
    except InvalidTokenError:
        raise unauthenticated("invalid_token") from None
    actor_var.set(p.audit_actor)
    request.state.actor = p.audit_actor
    return p
