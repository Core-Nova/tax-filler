"""Access-token verification and the principal (mirrors libs/security Principal/TokenVerifier).

Authorize against ``subject`` (owner), audit against ``actor`` (delegate). Only RS256; issuer,
audience and expiry are enforced; signing keys come from the identity JWKS and are cached.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import jwt
from jwt import PyJWKClient

from docscan.authz.catalogue import ROLE_NAMES
from docscan.authz.model import Person

DOCUMENTS_READ = "documents:read"
DOCUMENTS_WRITE = "documents:write"


class InvalidTokenError(Exception):
    pass


@dataclass(frozen=True)
class Principal:
    subject: str
    actor: str | None = None
    roles: frozenset[str] = frozenset()
    scopes: frozenset[str] = frozenset()
    tax_years: frozenset[int] = frozenset()
    session_id: str | None = None
    delegation_id: str | None = None
    ws: str | None = None  # active firm (claim ws)
    ws_roles: frozenset[str] = frozenset()  # firm role keys or contact (claim ws_roles)
    amr: frozenset[str] = frozenset()  # sign-in methods (RFC 8176)
    azp: str | None = None
    audience: frozenset[str] = (
        frozenset()
    )  # claim aud: the people's audience, or the one target service

    def person(self) -> Person:
        """The subject of the permission decision (docscan.authz)."""
        return Person(
            sub=self.subject,
            actor=self.actor,
            roles=self.roles,
            amr=self.amr,
            azp=self.azp,
            ws=self.ws,
            ws_roles=self.ws_roles,
        )

    @property
    def firm(self) -> str | None:
        """The active firm: ``ws`` only with ``ws_roles``. A ws without them is an own (solo) or
        custodian workspace, never a firm."""
        return self.ws if self.ws and self.ws_roles else None

    @property
    def is_client_token(self) -> bool:
        """A client-credentials token (P06): the client is the subject and nothing of a person is in
        it (mirrors libs/security `Principal.isClientToken`)."""
        return (
            self.azp is not None
            and self.subject == self.azp
            and self.actor is None
            and not self.roles
            and self.delegation_id is None
            and self.session_id is None
            and self.ws is None
        )

    @property
    def audit_actor(self) -> str:
        return self.actor or self.subject

    @property
    def is_delegated(self) -> bool:
        return self.actor is not None

    @property
    def is_custodian(self) -> bool:
        """A custodian token (AC05 exchange): an actor without a grant, with a ``ws`` that is not a
        firm. ``sub`` is the managed taxpayer, ``ws`` the workspace identity-service found in
        custody of it when it issued the token (5 minutes)."""
        return (
            self.actor is not None
            and self.delegation_id is None
            and self.ws is not None
            and not self.ws_roles
        )

    def may_act(self, owner_id: str, scope: str, tax_year: int | None = None) -> bool:
        if self.subject != owner_id:
            return False
        if not self.is_delegated:
            return True
        if scope not in self.scopes:
            return False
        return tax_year is None or tax_year in self.tax_years


class TokenVerifier:
    def __init__(
        self,
        issuer: str,
        audience: str,
        jwks_uri: str | None = None,
        key: Any | None = None,
        service_audience: str | None = None,
    ):
        """Pass ``jwks_uri`` for production or a fixed public ``key`` (tests). ``service_audience``
        is this service's own name, which identity-service puts in ``aud`` of a client-credentials
        token fetched for it (P06); a token for another service is refused."""
        self._issuer, self._fixed_key = issuer, key
        self._audience: str | list[str] = (
            [audience, service_audience] if service_audience else audience
        )
        self._jwks = PyJWKClient(jwks_uri, cache_keys=True, lifespan=300) if jwks_uri else None

    def verify(self, token: str) -> Principal:
        try:
            key = self._fixed_key
            if key is None:
                assert self._jwks is not None
                key = self._jwks.get_signing_key_from_jwt(token).key
            claims = jwt.decode(
                token,
                key,
                algorithms=["RS256"],
                audience=self._audience,
                issuer=self._issuer,
                options={"require": ["sub", "exp", "iat"]},
            )
        except Exception as exc:  # never include the token in the message
            raise InvalidTokenError(f"token rejected: {type(exc).__name__}") from exc
        return to_principal(claims)


def _strings(raw: Any) -> list[str]:
    if isinstance(raw, str):
        return raw.split()
    if isinstance(raw, list):
        return [s for s in raw if isinstance(s, str) and s]
    return []


def _roles(raw: Any) -> frozenset[str]:
    """Role names the permission catalogue knows; others are dropped, as libs/security does."""
    return frozenset(name for name in _strings(raw) if name in ROLE_NAMES)


def to_principal(claims: dict[str, Any]) -> Principal:
    act = claims.get("act")
    actor = act.get("sub") if isinstance(act, dict) and isinstance(act.get("sub"), str) else None
    years = claims.get("tax_years")
    ws = claims.get("ws") if isinstance(claims.get("ws"), str) and claims["ws"].strip() else None
    ws_roles = claims.get("ws_roles")
    return Principal(
        subject=claims["sub"],
        actor=actor,
        roles=_roles(claims.get("roles")),
        scopes=frozenset(_strings(claims.get("scope"))),
        tax_years=frozenset(y for y in years if isinstance(y, int) and not isinstance(y, bool))
        if isinstance(years, list)
        else frozenset(),
        session_id=claims.get("sid"),
        delegation_id=claims.get("delegation_id"),
        ws=ws,
        # firm roles count only with an active firm (as libs/security TokenClaims)
        ws_roles=frozenset(_strings(ws_roles))
        if ws and isinstance(ws_roles, list)
        else frozenset(),
        amr=frozenset(_strings(claims.get("amr"))),
        azp=claims.get("azp") if isinstance(claims.get("azp"), str) else None,
        audience=frozenset(_strings(claims.get("aud"))),
    )
