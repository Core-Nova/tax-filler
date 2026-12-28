"""FastAPI application: ``python -m docscan.api`` (port 8085)."""

import logging
import re
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any

from anyio import to_thread
from fastapi import APIRouter, FastAPI, Request, Response

from docscan.api.document_types import router as document_types_router
from docscan.api.documents import API_PREFIX
from docscan.api.documents import router as documents_router
from docscan.api.export import router as export_router
from docscan.api.health import router as health_router
from docscan.api.imports import router as imports_router
from docscan.api.metrics import MetricsMiddleware
from docscan.api.metrics import router as metrics_router
from docscan.api.problems import install_handlers
from docscan.clients.bus import Bus
from docscan.clients.malware import ClamdScanner, MalwareGate
from docscan.clients.storage import Storage
from docscan.clients.tokens import TokenVerifier
from docscan.config import Settings
from docscan.doctypes import load_registry
from docscan.errortracking import ErrorTrackingSettings, build_reporter, install
from docscan.events.flag_refresh import FlagRefresher, build_flag_refresher
from docscan.events.revoked import RevokedGrantFollower
from docscan.firm.bridges_controller import router as bridges_router
from docscan.firm.config import FileAccessDeps, build_file_service
from docscan.firm.controller import router as files_router
from docscan.firm.erasure_controller import router as entity_retention_router
from docscan.firm.export_controller import router as client_exports_router
from docscan.firm.firm_export_controller import router as firm_exports_router
from docscan.firm.ingest_controller import router as ingest_router
from docscan.firm.journal_controller import router as journal_router
from docscan.firm.kinds_controller import router as kinds_router
from docscan.firm.model import KINDS
from docscan.firm.sort_controller import router as sort_router
from docscan.firm.statement_controller import router as statement_router
from docscan.firm.store_controller import router as store_router
from docscan.flags import ERROR_REPORTING, FlagStore
from docscan.logs import actor_var, request_id_var
from docscan.logs import configure as configure_logging
from docscan.repositories.db import Database
from docscan.repositories.revoked_grants import RevokedGrantCache
from docscan.schemas.problems import ProblemError
from docscan.services.audit import DecisionAuditor
from docscan.services.broker_import import BrokerImportService, ImportStores
from docscan.services.document_types import DocumentTypeService
from docscan.services.documents import DocumentService

from .version import router as version_router

log = logging.getLogger("docscan.http")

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
    flag_refresher: FlagRefresher | None = None  # admin-service's flag snapshot (None: not set)
    broker: BrokerImportService | None = None  # K19, flag documents.broker_csv
    document_types: DocumentTypeService | None = None  # TX05, flag documents.type_registry


def build_components(
    settings: Settings | None = None, verifier: TokenVerifier | None = None
) -> Components:
    s = settings or Settings()
    db = Database(s.database_url, s.db_schema, s.db_pool_max)
    storage, bus = Storage(s), Bus(s)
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
    refresher = build_flag_refresher(s, flags)
    broker = BrokerImportService(s, ImportStores(db, storage, bus), service, flags)
    types = DocumentTypeService(load_registry(s.scan_country, KINDS), flags)  # checked at start
    return Components(
        s,
        db,
        storage,
        bus,
        verifier,
        service,
        audit,
        revoked,
        files,
        flags,
        refresher,
        broker,
        types,
    )


_ROUTERS: tuple[APIRouter, ...] = (
    health_router,
    metrics_router,
    documents_router,
)


async def request_context(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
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


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    c: Components = app.state.c
    own: bool = app.state.own_components
    if own:
        configure_logging(c.settings.log_level)
        flags = c.flags  # OP01: no DSN, no reporter; the flag is read at every report
        install(
            build_reporter(
                ErrorTrackingSettings.from_env(),
                lambda: flags is not None and flags.enabled(ERROR_REPORTING, None),
            )
        )
        await to_thread.run_sync(c.db.open)
        await c.bus.connect()
        if c.revoked is not None:
            await RevokedGrantFollower(c.settings, c.bus, c.revoked).start()
    if c.flag_refresher is not None:
        c.flag_refresher.start()
    try:
        yield
    finally:
        if c.flag_refresher is not None:
            await c.flag_refresher.stop()
        if own:
            await c.bus.close()
            c.db.close()


def _include_routers(app: FastAPI) -> None:
    app.include_router(export_router, prefix=API_PREFIX)
    app.include_router(version_router)
    app.include_router(sort_router)  # before files_router: /v1/files/sort-queue is not a file id
    app.include_router(store_router)  # POST /v1/files/visits before the file routes
    app.include_router(files_router)
    app.include_router(statement_router)
    app.include_router(bridges_router)  # AF41 phase 2, flag firm.bookkeeping_bridges
    app.include_router(journal_router)  # AF41, flag firm.journal_import
    app.include_router(client_exports_router)  # AF28, flag firm.data_protection
    app.include_router(firm_exports_router)  # AF27, flag firm.firm_export
    app.include_router(entity_retention_router)  # AF28, flag firm.data_protection
    app.include_router(ingest_router)  # service calls (P06): /v1/internal/firm-files
    app.include_router(kinds_router)  # AF52: GET /v1/record-kinds
    app.include_router(document_types_router)  # TX05, flag documents.type_registry
    app.include_router(imports_router)  # K19, flag documents.broker_csv
    for router in _ROUTERS:
        app.include_router(router)


def create_app(components: Components | None = None) -> FastAPI:
    app = FastAPI(title="document-service", version="0.1.0", lifespan=_lifespan)
    app.state.own_components = components is None
    app.state.c = components or build_components()
    install_handlers(app)
    app.middleware("http")(request_context)
    app.add_middleware(MetricsMiddleware)  # OP01: outermost, so it sees the final status
    _include_routers(app)
    return app


def create_default_app() -> FastAPI:
    return create_app()


__all__ = ["Components", "ProblemError", "build_components", "create_app", "create_default_app"]
