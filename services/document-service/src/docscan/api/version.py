"""``GET /version``: which build is running, without authentication (PV22). The admin System page
compares these answers across services to show drift. The values come from the environment the
image was built or deployed with, never from the source."""

from __future__ import annotations

from collections.abc import Mapping

from fastapi import APIRouter

from docscan.config import build_env

SERVICE = "document-service"

router = APIRouter()


def build_info(env: Mapping[str, str] | None = None) -> dict[str, str]:
    """The answer of ``/version``; ``env`` is injectable so tests need no process environment."""
    source = build_env() if env is None else env
    return {
        "service": SERVICE,
        "version": source.get("TAXFILLER_VERSION") or "dev",
        "commit": source.get("TAXFILLER_COMMIT") or "unknown",
        "builtAt": source.get("TAXFILLER_BUILT_AT") or "unknown",
    }


@router.get("/version")
async def version() -> dict[str, str]:
    return build_info()
