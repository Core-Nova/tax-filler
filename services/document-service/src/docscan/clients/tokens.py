"""Access-token verification (mirrors libs/security TokenVerifier). Only RS256; issuer, audience
and expiry are enforced; signing keys come from the identity JWKS and are cached."""

from __future__ import annotations

from typing import Any

import jwt
from jwt import PyJWKClient

from docscan.models.principal import Principal, to_principal


class InvalidTokenError(Exception):
    @classmethod
    def rejected(cls, exc: Exception) -> InvalidTokenError:
        """The message names the kind of failure only (the token itself could be personal data)."""
        return cls(f"token rejected: {type(exc).__name__}")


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
            raise InvalidTokenError.rejected(exc) from exc
        return to_principal(claims)
