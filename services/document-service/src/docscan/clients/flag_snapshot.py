"""Admin-service's flag snapshot over HTTP, with a client-credentials token (a port of the BFF's
``ServiceTokenSource`` and libs/flags ``HttpSnapshotSource``).

* ``ClientCredentialsToken`` asks identity's token endpoint (HTTP Basic client id and secret, form
  body ``grant_type=client_credentials`` and the scope) and keeps the token until 30 seconds before
  it expires.
* ``HttpSnapshotSource.fetch`` calls ``GET /v1/flags/snapshot`` (optionally ``?environment=``) with
  that token and returns the parsed JSON object. It raises ``SnapshotUnavailableError`` for
  anything but a 200 with a JSON object.

Nothing here logs; the messages name the status code or the kind of failure, never a token, a secret
or a body.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Protocol
from urllib.parse import urljoin

import httpx

SNAPSHOT_PATH = "/v1/flags/snapshot"
SCOPE = "flags:read"
_RENEW_BEFORE_SECONDS = 30.0
_DEFAULT_LIFETIME_SECONDS = 300.0


class SnapshotUnavailableError(RuntimeError):
    """The snapshot could not be fetched; the caller keeps the one it has. The messages name a
    status code or the kind of failure, never a token, a secret or a body."""

    @classmethod
    def transport(cls, what: str, exc: Exception) -> SnapshotUnavailableError:
        return cls(f"{what} request failed: {type(exc).__name__}")

    @classmethod
    def token_status(cls, code: int) -> SnapshotUnavailableError:
        return cls(f"token endpoint answered {code}")

    @classmethod
    def snapshot_status(cls, code: int) -> SnapshotUnavailableError:
        return cls(f"snapshot request answered {code}")

    @classmethod
    def no_token(cls) -> SnapshotUnavailableError:
        return cls("token endpoint returned no access token")

    @classmethod
    def not_json_object(cls, what: str) -> SnapshotUnavailableError:
        return cls(f"{what} did not answer a JSON object")


class SnapshotSource(Protocol):
    """Where the current snapshot comes from; ``fetch`` raises ``SnapshotUnavailableError``."""

    def fetch(self) -> dict[str, Any]: ...


@dataclass(frozen=True)
class ClientCredentials:
    token_url: str
    client_id: str
    client_secret: str = field(repr=False)
    scope: str = SCOPE


class ClientCredentialsToken:
    """A cached service token; renewed when it is about to expire. Not for concurrent callers: the
    refresher is the only one."""

    def __init__(
        self,
        http: httpx.Client,
        credentials: ClientCredentials,
        clock: Callable[[], float],
    ):
        self._http, self._credentials, self._clock = http, credentials, clock
        self._token: str | None = None
        self._expires_at = 0.0

    def token(self) -> str:
        if self._token is not None and self._expires_at - self._clock() > _RENEW_BEFORE_SECONDS:
            return self._token
        return self._renew()

    def forget(self) -> None:
        """Drops the token (the resource server refused it)."""
        self._token = None

    def _renew(self) -> str:
        c = self._credentials
        try:
            response = self._http.post(
                c.token_url,
                auth=(c.client_id, c.client_secret),
                data={"grant_type": "client_credentials", "scope": c.scope},
            )
        except httpx.HTTPError as exc:
            raise SnapshotUnavailableError.transport("token", exc) from exc
        if response.status_code != httpx.codes.OK:
            raise SnapshotUnavailableError.token_status(response.status_code)
        body = _json_object(response, "token endpoint")
        token, lifetime = body.get("access_token"), body.get("expires_in")
        if not isinstance(token, str) or not token:
            raise SnapshotUnavailableError.no_token()
        seconds = (
            float(lifetime)
            if isinstance(lifetime, int | float) and not isinstance(lifetime, bool)
            else _DEFAULT_LIFETIME_SECONDS
        )
        self._token, self._expires_at = token, self._clock() + seconds
        return token


def _json_object(response: httpx.Response, what: str) -> dict[str, Any]:
    try:
        body = response.json()
    except ValueError as exc:
        raise SnapshotUnavailableError.not_json_object(what) from exc
    if not isinstance(body, dict):
        raise SnapshotUnavailableError.not_json_object(what)
    return body


class HttpSnapshotSource:
    def __init__(
        self,
        http: httpx.Client,
        base_url: str,
        tokens: ClientCredentialsToken,
        environment: str = "",
    ):
        self._http, self._tokens = http, tokens
        self._url = urljoin(base_url.strip(), SNAPSHOT_PATH)
        self._params = {"environment": environment.strip()} if environment.strip() else {}

    def fetch(self) -> dict[str, Any]:
        token = self._tokens.token()
        try:
            response = self._http.get(
                self._url,
                params=self._params,
                headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            )
        except httpx.HTTPError as exc:
            raise SnapshotUnavailableError.transport("snapshot", exc) from exc
        if response.status_code == httpx.codes.UNAUTHORIZED:
            self._tokens.forget()
        if response.status_code != httpx.codes.OK:
            raise SnapshotUnavailableError.snapshot_status(response.status_code)
        return _json_object(response, "snapshot")
