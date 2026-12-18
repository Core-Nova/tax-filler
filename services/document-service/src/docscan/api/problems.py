"""Problem+json responses with a stable ``code`` and ``requestId`` (mirrors libs/web Problem.kt);
the error type itself is :class:`docscan.schemas.problems.ProblemError`."""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from docscan.schemas.problems import ProblemError

log = logging.getLogger("docscan.api")


PROBLEM_JSON = "application/problem+json"


def problem_response(
    request: Request,
    status: int,
    code: str,
    title: str,
    detail: str | None = None,
    errors: list[dict[str, str]] | None = None,
    extra: dict[str, object] | None = None,
) -> JSONResponse:
    body: dict = {
        **(extra or {}),
        "type": f"https://taxfiller.example/problems/{code}",
        "title": title,
        "status": status,
        "code": code,
        "requestId": getattr(request.state, "request_id", None),
    }
    if detail:
        body["detail"] = detail
    if errors:
        body["errors"] = errors
    return JSONResponse(body, status_code=status, media_type=PROBLEM_JSON)


def install_handlers(app: FastAPI) -> None:
    @app.exception_handler(ProblemError)
    async def _problem(request: Request, e: ProblemError):
        return problem_response(request, e.status, e.code, e.title, e.detail, extra=e.extra)

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, e: RequestValidationError):
        # field names and codes only; never echo submitted values
        errors = [
            {"field": ".".join(str(p) for p in err["loc"][1:]), "code": err["type"]}
            for err in e.errors()
        ]
        return problem_response(
            request, 400, "validation_failed", "Some fields are not valid", errors=errors
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, e: StarletteHTTPException):
        code = {404: "not_found", 405: "method_not_allowed"}.get(e.status_code, "http_error")
        return problem_response(request, e.status_code, code, "Request failed")

    @app.exception_handler(Exception)
    async def _unexpected(request: Request, e: Exception):
        log.error("unexpected error", exc_info=e)
        return problem_response(request, 500, "internal_error", "Something went wrong")
