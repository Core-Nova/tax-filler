"""Problem+json responses with a stable ``code`` and ``requestId`` (mirrors libs/web Problem.kt);
the error type itself is :class:`docscan.schemas.problems.ProblemError`."""

from __future__ import annotations

import logging
from typing import Any

import psycopg
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from docscan.errortracking import ErrorContext, report_error
from docscan.firm.scope_erasure_repository import refused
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
    body: dict[str, Any] = {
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


async def _problem(request: Request, e: ProblemError) -> JSONResponse:
    return problem_response(request, e.status, e.code, e.title, e.detail, extra=e.extra)


async def _database(request: Request, e: psycopg.Error) -> JSONResponse:
    """V48: the record's firm or client group was deleted while the request was under way."""
    if not refused(e):
        raise e
    return problem_response(request, 404, "not_found", "Not found")


async def _validation(request: Request, e: RequestValidationError) -> JSONResponse:
    # field names and codes only; never echo submitted values
    errors = [
        {"field": ".".join(str(p) for p in err["loc"][1:]), "code": err["type"]}
        for err in e.errors()
    ]
    return problem_response(
        request, 400, "validation_failed", "Some fields are not valid", errors=errors
    )


async def _http(request: Request, e: StarletteHTTPException) -> JSONResponse:
    code = {404: "not_found", 405: "method_not_allowed"}.get(e.status_code, "http_error")
    return problem_response(request, e.status_code, code, "Request failed")


def _error_context(request: Request) -> ErrorContext:
    """Route template, method and request id only; never the path, query, headers or body."""
    route = request.scope.get("route")
    template = getattr(route, "path", None)
    return ErrorContext(
        kind="request",
        route=template if isinstance(template, str) else None,
        method=request.method,
        request_id=getattr(request.state, "request_id", None),
    )


async def _unexpected(request: Request, e: Exception) -> JSONResponse:
    log.error("unexpected error", exc_info=e)
    report_error(e, _error_context(request))  # OP01: the only place that reports a request
    return problem_response(request, 500, "internal_error", "Something went wrong")


def install_handlers(app: FastAPI) -> None:
    app.add_exception_handler(ProblemError, _problem)  # type: ignore[arg-type]
    app.add_exception_handler(RequestValidationError, _validation)  # type: ignore[arg-type]
    app.add_exception_handler(psycopg.Error, _database)  # type: ignore[arg-type]
    app.add_exception_handler(StarletteHTTPException, _http)  # type: ignore[arg-type]
    app.add_exception_handler(Exception, _unexpected)
