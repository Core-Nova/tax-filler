"""The bearer token of a request as a :class:`Principal` (401 without a valid one)."""

from __future__ import annotations

from collections.abc import Callable

from fastapi import Request

from docscan.clients.tokens import InvalidTokenError
from docscan.logs import actor_var
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, unauthenticated


def bearer(request: Request) -> Principal:
    """Verifies ``Authorization: Bearer`` with the app's verifier; sets the log actor."""
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise unauthenticated()
    try:
        p: Principal = request.app.state.c.verifier.verify(token.strip())
    except InvalidTokenError:
        raise unauthenticated("invalid_token") from None
    actor_var.set(p.audit_actor)
    request.state.actor = p.audit_actor
    return p


def authenticate(request: Request) -> Principal:
    """A person's token. A client-credentials token (a service) is refused on every route that does
    not declare a service call (P06, as libs/web does): 403 ``service_route_required``."""
    p = bearer(request)
    if p.is_client_token:
        raise ProblemError(403, "service_route_required", "Not a route for services")
    return p


class _ServiceCall:
    """The check of one ``service_call`` dependency: the scope it needs."""

    def __init__(self, scope: str) -> None:
        self.scope = scope

    def __call__(self, request: Request) -> Principal:
        p = bearer(request)
        if not p.is_client_token:
            raise ProblemError(403, "service_token_required", "Only for services")
        if request.app.state.c.settings.service_name not in p.audience:
            raise ProblemError(403, "service_audience_mismatch", "The token is for another service")
        if self.scope not in p.scopes:
            raise ProblemError(403, "service_scope_required", "The token lacks the scope")
        return p


def service_call(scope: str) -> Callable[[Request], Principal]:
    """The dependency of a route other services call with their own token (P06): a client token
    that names this service in ``aud`` and carries ``scope``; a person's token, another service's
    or one without the scope is 403 (``service_token_required``, ``service_audience_mismatch``,
    ``service_scope_required``). Every such route is listed in contracts/service-calls.yaml."""
    return _ServiceCall(scope)
