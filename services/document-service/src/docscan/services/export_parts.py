"""What the data export adds to each document (V49, GDPR art. 15): the recognised text, a link to
every stored page image and every extraction kept, confirmed or not.

One answer has to be built while the BFF waits, so the parts are filled in document by document
until the time or the size of :class:`ExportLimits` is used up. A part that did not fit is named in
the document's ``leftOut``, never dropped silently; the document itself and the link to its original
are always there. Everything belongs to the document rows of the caller: nothing here reads a
firm's files (``firm_file``).
"""

from __future__ import annotations

import json
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from docscan.clients.storage import ObjectMissingError
from docscan.models.envelope import DATA_KEY_ID
from docscan.repositories.db import Database
from docscan.services.datakeys import TEXT_PART, DataKeyError, SealedObjects

TEXT, PAGES, VALUES = "recognisedText", "pages", "extractedValues"
FIELD_KEYS = ("key", "value", "confidence", "page")
LINK_BYTES = 800  # about one page entry with its signed link


@dataclass(frozen=True)
class ExportLimits:
    link_ttl_seconds: int
    parts_seconds: float
    parts_max_bytes: int
    clock: Callable[[], float] = time.monotonic


class Budget:
    """The time and size left; the clock starts with the export."""

    def __init__(self, limits: ExportLimits):
        self._clock, self._left = limits.clock, limits.parts_max_bytes
        self._until = limits.clock() + limits.parts_seconds

    @property
    def open(self) -> bool:
        return self._left > 0 and self._clock() < self._until

    def take(self, size: int) -> bool:
        if size > self._left:
            return False
        self._left -= size
        return True


class ExportParts:
    def __init__(self, db: Database, objects: SealedObjects, limits: ExportLimits):
        self.db, self.objects, self.storage = db, objects, objects.storage
        self.ttl, self.budget = limits.link_ttl_seconds, Budget(limits)

    def of(self, doc: dict[str, Any], has_object: bool) -> dict[str, Any]:
        """The three parts and ``leftOut``; a part is null or empty when nothing is stored."""
        out: dict[str, Any] = {TEXT: None, PAGES: [], VALUES: []}
        left_out: list[str] = []
        builders: list[tuple[str, Callable[[dict[str, Any]], Any]]] = [(VALUES, self._values)]
        if has_object:
            builders = [(TEXT, self._text), (PAGES, self._pages), *builders]
        for name, build in builders:
            built = build(doc) if self.budget.open else None
            if built is None:
                left_out.append(name)
            else:
                out[name] = built[0]
        return {**out, "leftOut": left_out}

    # each builder answers (value,), or None when it did not fit --------------------------
    def _text(self, doc: dict[str, Any]) -> tuple[dict[str, Any] | None] | None:
        """Whatever the flag of the text screen says: what is stored is the person's to have."""
        try:
            data = self.objects.read(doc, TEXT_PART)
        except (ObjectMissingError, DataKeyError):  # none was kept, or nobody can open it
            return (None,)
        if not self.budget.take(len(data)):
            return None
        return ({"documentId": str(doc["id"]), **json.loads(data)},)

    def _pages(self, doc: dict[str, Any]) -> tuple[list[dict[str, Any]]] | None:
        pages: list[dict[str, Any]] = []
        for n in self._stored_pages(doc):
            if not self.budget.open or not self.budget.take(LINK_BYTES):
                return None
            url = self._page_link(doc, n)
            if url is not None:
                pages.append({"page": n, "imageUrl": url, "downloadExpiresInSeconds": self.ttl})
        return (pages,)

    def _stored_pages(self, doc: dict[str, Any]) -> list[int]:
        stored = set(self.storage.keys(self.storage.object_prefix(doc["storage_key"])))
        numbers = range(doc["page_count"] or 0)
        return [n for n in numbers if self.storage.page_key(doc["storage_key"], n) in stored]

    def _page_link(self, doc: dict[str, Any], n: int) -> str | None:
        name = f"taxfiller-{doc['id']}-page-{n + 1}.png"
        key = self.storage.page_key(doc["storage_key"], n)
        if doc.get("object_key_id") == DATA_KEY_ID:  # as the original: a plain copy, cleaned up
            try:
                data = self.objects.read(doc, f"page/{n}")
            except (ObjectMissingError, DataKeyError):
                return None
            key = self.storage.export_copy_key(uuid.uuid4().hex, f"{doc['id']}-{n}")
            self.storage.put(key, data, "image/png")
        return self.storage.presign_get(key, self.ttl, name)

    def _values(self, doc: dict[str, Any]) -> tuple[list[dict[str, Any]]] | None:
        rows = self.db.get_extraction_versions(doc["id"])
        values = [_extraction(row, row is rows[-1]) for row in rows]
        size = len(json.dumps(values, ensure_ascii=False).encode())
        return (values,) if self.budget.take(size) else None


def _extraction(row: dict[str, Any], current: bool) -> dict[str, Any]:
    result = row["result_json"] or {}
    return {
        "version": row["version"],
        "current": current,
        "docType": result.get("doc_type"),
        "fields": [{k: f.get(k) for k in FIELD_KEYS} for f in result.get("fields") or []],
    }
