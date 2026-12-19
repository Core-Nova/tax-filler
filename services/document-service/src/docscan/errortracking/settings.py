"""Settings of the error reporter, read from the environment (the BFF's variable names)."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass


def _int(env: Mapping[str, str], name: str, default: int) -> int:
    try:
        value = int(env.get(name, "").strip() or default)
    except ValueError:
        return default
    return value if value > 0 else default


@dataclass(frozen=True)
class ErrorTrackingSettings:
    """``ERROR_TRACKING_DSN`` empty (the default) means no reporter at all."""

    dsn: str = ""
    environment: str = ""
    release: str = "unknown"
    service: str = "document-service"
    timeout_ms: int = 2000
    max_per_minute: int = 30
    patterns_path: str = ""

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> ErrorTrackingSettings:
        e = os.environ if env is None else env
        return cls(
            dsn=e.get("ERROR_TRACKING_DSN", "").strip(),
            environment=e.get("ERROR_TRACKING_ENVIRONMENT", "") or e.get("VERSION_ENVIRONMENT", ""),
            release=e.get("TAXFILLER_COMMIT", "") or "unknown",
            timeout_ms=_int(e, "ERROR_TRACKING_TIMEOUT_MS", 2000),
            max_per_minute=_int(e, "ERROR_TRACKING_MAX_PER_MINUTE", 30),
            patterns_path=e.get("ERROR_TRACKING_PATTERNS_PATH", ""),
        )

    def __repr__(self) -> str:  # the DSN holds the project key: never printed
        return f"ErrorTrackingSettings(enabled={bool(self.dsn)}, environment={self.environment!r})"
