"""Problem+json errors with a stable ``code`` and ``requestId`` (mirrors libs/web Problem.kt)."""

from __future__ import annotations


class ProblemError(Exception):
    """``extra``: extension members at the top level of the body (``currentVersion``,
    ``lockReason``, ``reason``; the record pattern's 409s, libs/records)."""

    def __init__(
        self,
        status: int,
        code: str,
        title: str,
        detail: str | None = None,
        extra: dict[str, object] | None = None,
    ):
        super().__init__(f"{code}: {title}")
        self.status, self.code, self.title, self.detail = status, code, title, detail
        self.extra = extra or {}


def not_found(code: str = "document_not_found") -> ProblemError:
    return ProblemError(404, code, "Not found")


def unauthenticated(code: str = "unauthenticated") -> ProblemError:
    return ProblemError(401, code, "Sign in required")


def conflict(code: str, title: str = "Conflict") -> ProblemError:
    return ProblemError(409, code, title)


def invalid(code: str, title: str = "The request is not valid") -> ProblemError:
    return ProblemError(400, code, title)
