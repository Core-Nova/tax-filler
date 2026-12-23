"""Broker CSV import (K19, flag ``documents.broker_csv``): a file in our own neutral layout
(``docscan.pipeline.brokercsv``) becomes one ``broker_statement`` document per trade, each final at
once (nothing to scan) and announced with its own ``document.extracted`` (``source: import``), so
filing-service keeps one proposal per trade as for a scanned document.

Ids are derived from the taxpayer, the case, the file's sha256 and the row: the same file imported
again into the same case makes no new document, and its events go out again with the same
de-duplication ids, so a publish that failed half way is mended by importing the file once more.
No CSV bytes are stored (the values are in the extraction); only ids and counts are logged.
"""

from __future__ import annotations

import hashlib
import logging
import uuid
from dataclasses import dataclass
from typing import Any, Protocol

from anyio import to_thread

from docscan.clients.bus import Bus
from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.flags import BROKER_CSV, FlagClient
from docscan.logs import ctx
from docscan.models.principal import Principal
from docscan.pipeline.brokercsv import (
    CONTENT_TYPE,
    DOC_TYPE,
    LAYOUT,
    BrokerCsvError,
    Sale,
    parse_broker_csv,
    sale_extraction,
)
from docscan.repositories.db import Database
from docscan.schemas.problems import ProblemError, not_found

log = logging.getLogger("docscan.broker_import")

# the namespace of the derived document ids (a fixed random UUID: never change it)
ID_NAMESPACE = uuid.UUID("6b0f3c55-5d0e-4c9b-9a51-2f1f8e4b7a11")
SOURCE = "import"


class CaseWriteGate(Protocol):
    """Who may add documents to a case (DocumentService)."""

    def require_case_write(self, principal: Principal, case_id: str, tax_year: int) -> None: ...

    def custodian_ws(self, principal: Principal) -> str | None: ...


def document_id(owner: str, case_id: str, digest: str, row: int) -> uuid.UUID:
    """The id of the document of one row of one file in one case (stable across imports)."""
    return uuid.uuid5(ID_NAMESPACE, f"{owner}:{case_id}:{digest}:{row}")


@dataclass(frozen=True)
class ImportStores:
    """Where an import goes: the rows, the (never written) object keys and the bus."""

    db: Database
    storage: Storage
    bus: Bus | None


@dataclass(frozen=True)
class ImportTarget:
    """The case a file goes into, and the file's sha256."""

    case_id: str
    tax_year: int
    digest: str


class BrokerImportService:
    def __init__(
        self,
        settings: Settings,
        stores: ImportStores,
        gate: CaseWriteGate,
        flags: FlagClient | None,
    ):
        self.s, self.db, self.storage, self.bus = settings, stores.db, stores.storage, stores.bus
        self.gate, self.flags = gate, flags

    def require_enabled(self, principal: Principal) -> None:
        """Off for the taxpayer: 404, as if the route did not exist."""
        if self.flags is None or not self.flags.enabled(BROKER_CSV, principal.subject):
            raise not_found("not_found")

    async def import_csv(
        self, principal: Principal, case_id: str, tax_year: int, data: bytes
    ) -> dict[str, Any]:
        """Parse, store and announce. 422 ``broker_csv_invalid`` with the issues (row, column,
        code; never a cell) for a refused file; 503 ``queue_unavailable`` when the events could not
        go out (import the same file again: nothing is doubled)."""
        self.require_enabled(principal)
        await to_thread.run_sync(self.gate.require_case_write, principal, case_id, tax_year)
        sales = self._parse(data)
        target = ImportTarget(case_id, tax_year, hashlib.sha256(data).hexdigest())
        docs = [self._row(principal, target, s, len(data)) for s in sales]
        created = await to_thread.run_sync(self.db.insert_imported, docs)
        await self._announce(principal, docs)
        log.info(
            "broker csv imported",
            extra=ctx(caseId=case_id, rows=len(docs), created=sum(created)),
        )
        return {
            "layout": LAYOUT,
            "docType": DOC_TYPE,
            "count": len(docs),
            "created": sum(created),
            "documents": [{"documentId": str(d["id"]), "row": d["result"]["row"]} for d in docs],
        }

    @staticmethod
    def _parse(data: bytes) -> tuple[Sale, ...]:
        try:
            return parse_broker_csv(data).sales
        except BrokerCsvError as exc:
            log.info("broker csv refused", extra=ctx(problems=len(exc.issues)))
            issues = [{"row": i.row, "column": i.column, "code": i.code} for i in exc.issues]
            raise ProblemError(
                422, "broker_csv_invalid", "The file is not a valid trade list",
                extra={"issues": issues},
            ) from None  # fmt: skip

    def _row(
        self, principal: Principal, target: ImportTarget, sale: Sale, size: int
    ) -> dict[str, Any]:
        doc_id = document_id(principal.subject, target.case_id, target.digest, sale.row)
        return {
            "id": doc_id,
            "owner_id": principal.subject,
            "workspace_id": self.gate.custodian_ws(principal),
            "case_id": target.case_id,
            "tax_year": target.tax_year,
            "status": "done",
            "doc_type": DOC_TYPE,
            # no object is written under this key: deleting the document finds nothing to remove
            "storage_key": self.storage.original_key(principal.subject, doc_id),
            "size": size,
            "content_type": CONTENT_TYPE,
            "template_set_version": LAYOUT,
            "actor_id": principal.audit_actor,
            "result": sale_extraction(sale),
        }

    async def _announce(self, principal: Principal, docs: list[dict[str, Any]]) -> None:
        if self.bus is None:
            return
        try:
            for d in docs:
                await self.bus.publish(
                    self.s.event_subject("extracted"),
                    extracted_event(d, principal.audit_actor),
                    msg_id=f"extracted:{d['id']}:{LAYOUT}",
                )
        except Exception as exc:
            log.warning("could not announce imported documents", extra=ctx(rows=len(docs)))
            raise ProblemError(503, "queue_unavailable", "Try again shortly") from exc


def extracted_event(doc: dict[str, Any], actor: str) -> dict[str, Any]:
    """``document.extracted`` of one imported document: the scan's shape plus ``source``."""
    result = doc["result"]
    return {
        "documentId": str(doc["id"]),
        "ownerId": doc["owner_id"],
        "caseId": doc["case_id"],
        "taxYear": doc["tax_year"],
        "actorId": actor,
        "templateSetVersion": LAYOUT,
        "status": "done",
        "docType": DOC_TYPE,
        "layout": LAYOUT,
        "pageCount": 0,
        "missingRequired": [],
        "source": SOURCE,
        "fields": result["fields"],
    }
