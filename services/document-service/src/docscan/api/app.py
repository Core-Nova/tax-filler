"""FastAPI application: ``python -m docscan.api`` (port 8085)."""

import logging
import re
import time
import uuid
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Annotated, Any

from anyio import to_thread
from fastapi import APIRouter, Depends, FastAPI, Query, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from docscan.api.export import router as export_router
from docscan.api.problems import install_handlers
from docscan.clients.bus import Bus
from docscan.clients.malware import ClamdScanner, MalwareGate
from docscan.clients.storage import Storage
from docscan.clients.tokens import TokenVerifier
from docscan.config import Settings
from docscan.events.revoked import RevokedGrantFollower
from docscan.firm.bridges_controller import router as bridges_router
from docscan.firm.config import FileAccessDeps, build_file_service
from docscan.firm.controller import router as files_router
from docscan.firm.erasure_controller import router as entity_retention_router
from docscan.firm.export_controller import router as client_exports_router
from docscan.firm.ingest_controller import router as ingest_router
from docscan.firm.sort_controller import router as sort_router
from docscan.firm.statement_controller import router as statement_router
from docscan.firm.store_controller import router as store_router
from docscan.flags import FlagStore
from docscan.logs import actor_var, request_id_var
from docscan.logs import configure as configure_logging
from docscan.models.principal import Principal
from docscan.repositories.db import Database
from docscan.repositories.revoked_grants import RevokedGrantCache
from docscan.schemas.problems import ProblemError, not_found
from docscan.services.audit import DecisionAuditor
from docscan.services.documents import DocumentService

from .principal import authenticate
from .version import router as version_router

log = logging.getLogger("docscan.http")

API_PREFIX = "/v1"
_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


@dataclass
class Components:
    settings: Settings
    db: Database
    storage: Storage
    bus: Bus
    verifier: TokenVerifier
    service: DocumentService
    audit: DecisionAuditor | None = None
    revoked: RevokedGrantCache | None = None
    files: Any = None  # docscan.firm.service.FileService (AX11)
    flags: FlagStore | None = None


def build_components(
    settings: Settings | None = None, verifier: TokenVerifier | None = None
) -> Components:
    s = settings or Settings()
    db, storage, bus = Database(s.database_url, s.db_schema), Storage(s), Bus(s)
    verifier = verifier or TokenVerifier(
        s.issuer, s.audience, jwks_uri=s.jwks_uri, service_audience=s.service_name
    )
    audit = DecisionAuditor(s, bus)
    revoked = RevokedGrantCache()
    service = DocumentService(s, db, storage, bus, audit, revoked)
    flags = FlagStore()
    ignored = flags.enable(s.flags_enabled_keys)
    if ignored:
        log.warning("DOCUMENT_FLAGS_ENABLED: unknown flag keys ignored: %s", ", ".join(ignored))
    files = build_file_service(s, db, storage, bus, FileAccessDeps(flags, audit))
    malware = MalwareGate(flags, ClamdScanner(s.clamd_host, s.clamd_port, s.clamd_timeout_seconds))
    service.uploads.malware = files.uploads.malware = malware  # P08, flag document.malware_scan
    service.flags = flags  # AC01, flag accountant.taxpayer_access
    return Components(s, db, storage, bus, verifier, service, audit, revoked, files, flags)


class CreateDocument(BaseModel):
    caseId: str = Field(min_length=1, max_length=64)
    taxYear: int = Field(ge=2000, le=2100)
    typeHint: str | None = Field(default=None, max_length=64, pattern=r"^[a-z0-9_]+$")
    contentType: str = Field(min_length=1, max_length=100)
    size: int
    filename: str = Field(min_length=1, max_length=255)


def create_app(components: Components | None = None) -> FastAPI:
    own = components is None
    c = components or build_components()

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        if own:
            configure_logging(c.settings.log_level)
            await to_thread.run_sync(c.db.open)
            await c.bus.connect()
            if c.revoked is not None:
                await RevokedGrantFollower(c.settings, c.bus, c.revoked).start()
        try:
            yield
        finally:
            if own:
                await c.bus.close()
                c.db.close()

    app = FastAPI(title="document-service", version="0.1.0", lifespan=lifespan)
    app.state.c = c
    install_handlers(app)
    app.include_router(export_router, prefix=API_PREFIX)
    app.include_router(version_router)
    app.include_router(sort_router)  # before files_router: /v1/files/sort-queue is not a file id
    app.include_router(store_router)  # POST /v1/files/visits before the file routes
    app.include_router(files_router)
    app.include_router(statement_router)
    app.include_router(bridges_router)  # AF41 phase 2, flag firm.bookkeeping_bridges
    app.include_router(client_exports_router)  # AF28, flag firm.data_protection
    app.include_router(entity_retention_router)  # AF28, flag firm.data_protection
    app.include_router(ingest_router)  # service calls (P06): /v1/internal/firm-files

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        rid = request.headers.get("x-request-id", "")
        rid = rid if _REQUEST_ID_RE.match(rid) else uuid.uuid4().hex
        request.state.request_id = rid
        request_id_var.set(rid)
        actor_var.set(None)
        started = time.perf_counter()
        response = await call_next(request)
        response.headers["X-Request-Id"] = rid
        log.info(
            "request",
            extra={
                "ctx": {
                    "method": request.method,
                    "path": request.url.path,
                    "status": response.status_code,
                    "ms": round((time.perf_counter() - started) * 1000, 1),
                    "actor": getattr(request.state, "actor", None),
                }
            },
        )
        return response

    Auth = Annotated[Principal, Depends(authenticate)]

    # ------------------------------------------------------------------ health
    @app.get("/health/live")
    async def live() -> dict[str, str]:
        return {"status": "up"}

    @app.get("/health/ready")
    async def ready() -> JSONResponse:
        checks: dict[str, str] = {}

        async def probe(name: str, fn: Any, sync: bool = True) -> None:
            try:
                if sync:
                    await to_thread.run_sync(fn)
                else:
                    await fn()
                checks[name] = "up"
            except Exception:
                checks[name] = "down"

        await probe("database", c.db.ping)
        await probe("storage", c.storage.ping)
        await probe("nats", c.bus.ping, sync=False)
        ok = all(v == "up" for v in checks.values())
        return JSONResponse(
            {"status": "up" if ok else "down", "checks": checks}, status_code=200 if ok else 503
        )

    api = APIRouter(prefix=API_PREFIX)

    # ------------------------------------------------------------------ documents
    @api.post("/documents", status_code=201)
    def create_document(body: CreateDocument, p: Auth) -> dict[str, Any]:
        return c.service.create(
            p,
            case_id=body.caseId,
            tax_year=body.taxYear,
            type_hint=body.typeHint,
            content_type=body.contentType,
            size=body.size,
            filename=body.filename,
        )

    @api.post("/documents/{document_id}/complete", status_code=202)
    async def complete_document(document_id: str, p: Auth) -> dict[str, Any]:
        return await c.service.complete(p, document_id)

    @api.get("/documents/{document_id}")
    def get_document(document_id: str, p: Auth) -> dict[str, Any]:
        return c.service.get(p, document_id)

    @api.get("/documents/{document_id}/pages/{page}.png")
    def get_page(document_id: str, page: str, p: Auth) -> Response:
        if not page.isdigit():
            raise not_found("page_not_found")
        png = c.service.page_png(p, document_id, int(page))
        return Response(
            png,
            media_type="image/png",
            headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
        )

    @api.delete("/documents/{document_id}", status_code=204)
    async def delete_document(document_id: str, p: Auth) -> Response:
        await c.service.delete(p, document_id)
        return Response(status_code=204)

    @api.get("/documents")
    def list_documents(
        p: Auth, case_id: Annotated[str | None, Query(alias="caseId", max_length=64)] = None
    ) -> dict[str, Any]:
        return {"documents": c.service.list(p, case_id)}

    app.include_router(api)
    return app


def create_default_app() -> FastAPI:
    return create_app()


__all__ = ["Components", "ProblemError", "build_components", "create_app", "create_default_app"]
