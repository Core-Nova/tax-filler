"""Retention: documents of a deleted user or case, and abandoned uploads."""

from __future__ import annotations

import logging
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
