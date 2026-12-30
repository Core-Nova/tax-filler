"""Retention: documents of a deleted user or case, papers whose consent was withdrawn, and
abandoned uploads."""

from __future__ import annotations

import logging
from collections.abc import Collection
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from docscan.clients.storage import EXPORT_COPIES, Storage
from docscan.logs import ctx
from docscan.repositories.db import Database

log = logging.getLogger("docscan.services.retention")


def _delete_documents(db: Database, storage: Storage, docs: list[dict[str, Any]]) -> None:
    """Objects first, then the row (extraction and its versions cascade), so an interrupted run
    can be repeated."""
    for doc in docs:
        storage.delete_prefix(storage.object_prefix(doc["storage_key"]))
        db.delete_document(doc["id"])


def delete_user_documents(db: Database, storage: Storage, owner_id: str) -> int:
    """Delete every original, page image and row of ``owner_id``. Objects first, then rows, so an
    interrupted run can be repeated. Returns the number of documents removed."""
    docs = db.documents_of_owner(owner_id)
    _delete_documents(db, storage, docs)
    storage.delete_prefix(storage.taxpayer_prefix(owner_id))  # AC09 layout: anything left over
    log.info("user documents deleted", extra=ctx(count=len(docs)))
    return len(docs)


def delete_case_documents(
    db: Database, storage: Storage, case_id: str, owner_id: str | None = None
) -> int:
    """V33: delete every document of one deleted case (originals, page images, upload rows,
    extractions and their versions), the same steps as a deleted user's. Documents of other cases
    and firm files (another table, no case reference) are not touched. Safe to repeat; returns
    the number of documents removed."""
    docs = db.documents_of_case(case_id, owner_id)
    _delete_documents(db, storage, docs)
    log.info("case documents deleted", extra=ctx(count=len(docs)))
    return len(docs)


@dataclass(frozen=True)
class ConsentWithdrawal:
    """A withdrawn consent applied to one case of ``owner_id``: the papers ``document_ids`` and
    those of the types kept only with the consent, uploaded up to ``at``."""

    case_id: str
    owner_id: str
    at: datetime
    document_ids: frozenset[str] = frozenset()


def delete_consent_documents(
    db: Database, storage: Storage, withdrawal: ConsentWithdrawal, types: Collection[str]
) -> int:
    """Delete the papers of the case that may not be kept without the consent, with everything
    read from them, by the same steps as a deleted case's. ``types`` are matched against the tile
    the person added the paper to and the type read. A paper a workspace holds is the firm's, and
    one uploaded after the withdrawal is under a later consent: both stay. Safe to repeat."""
    docs = [
        doc
        for doc in db.documents_of_case(withdrawal.case_id, withdrawal.owner_id)
        if doc["workspace_id"] is None
        and doc["created_at"] <= withdrawal.at
        and (
            str(doc["id"]) in withdrawal.document_ids
            or doc["doc_type_hint"] in types
            or doc["doc_type"] in types
        )
    ]
    _delete_documents(db, storage, docs)
    log.info("documents without consent deleted", extra=ctx(count=len(docs)))
    return len(docs)


def cleanup_stale_uploads(
    db: Database, storage: Storage, older_than_seconds: int = 3600, now: datetime | None = None
) -> int:
    """Remove ``awaiting_upload`` rows (and any partial object) older than an hour."""
    stale = db.stale_uploads(older_than_seconds, now)
    for doc in stale:
        storage.delete_prefix(storage.object_prefix(doc["storage_key"]))
        db.delete_document(doc["id"])
    return len(stale)


def cleanup_export_copies(
    storage: Storage, older_than_seconds: int, now: datetime | None = None
) -> int:
    """Remove the plain copies of sealed originals made for data export links (AC09) once their
    links have expired."""
    cutoff = (now or datetime.now(UTC)) - timedelta(seconds=older_than_seconds)
    removed = storage.delete_older_than(f"{storage.prefix}{EXPORT_COPIES}/", cutoff)
    if removed:
        log.info("export copies removed", extra=ctx(count=removed))
    return removed
