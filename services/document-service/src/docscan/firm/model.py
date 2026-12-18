"""Firm files: kinds, sources, the state machine and the query and history models (AX11).

A file belongs to one client group (and optionally one entity of it), one year and one kind; the
folders a firm sees are year and kind. Statuses follow the firm demo's Documents screen:
``uploading`` (ticket given, bytes not checked yet) -> ``to_sort`` (no kind yet) or ``received``
-> ``reviewed`` -> ``booked`` (locked: ``file_booked``); side states ``unreadable`` and
``not_needed``; ``rejected`` when the upload was not an acceptable file.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime

from docscan.schemas.records import Move, StateMachine

KINDS = (
    "sales_invoices",
    "purchase_invoices",
    "bank_statements",
    "payroll",
    "contracts",
    "nra_letters",
    "filings",
    "other",
)
SOURCES = ("upload", "portal", "email", "scan", "nra", "bank")
DOC_STATUSES = ("new", "processed", "archived")
NEW, PROCESSED, ARCHIVED = DOC_STATUSES
PERIOD_PATTERN = r"^\d{4}(-(0[1-9]|1[0-2]))?$"  # YYYY or YYYY-MM
UPLOADING, TO_SORT, RECEIVED, BOOKED, REJECTED = (
    "uploading",
    "to_sort",
    "received",
    "booked",
    "rejected",
)
LOCK_BOOKED = "file_booked"

FILES = StateMachine(
    tones={
        "uploading": "info",
        "to_sort": "warning",
        "received": "info",
        "reviewed": "info",
        "booked": "success",
        "unreadable": "danger",
        "not_needed": "neutral",
        "rejected": "danger",
    },
    moves={
        "to_sort": (Move("sort", "received"),),
        "received": (
            Move("check", "reviewed"),
            Move("unreadable", "unreadable", ("comment",)),
            Move("notneeded", "not_needed"),
        ),
        "reviewed": (Move("book", "booked"), Move("back", "received")),
        "booked": (Move("reopen", "reviewed"),),
        "unreadable": (Move("newcopy", "received"),),
        "not_needed": (Move("undo", "received"),),
    },
)


@dataclass(frozen=True)
class Activity:
    """One history line: field names only, never values."""

    actor_id: str
    kind: str
    from_status: str | None = None
    to_status: str | None = None
    changes: tuple[str, ...] = ()
    note: str | None = None


@dataclass(frozen=True)
class Viewer:
    """Who lists: a contact sees shared files and own uploads; a member all but the restricted
    clients they are not assigned to (unless their role reads restricted clients)."""

    sub: str
    contact: bool
    sees_restricted: bool = False


@dataclass(frozen=True)
class FileQuery:
    client: str | None = None
    entity: str | None = None
    year: int | None = None
    kind: str | None = None
    statuses: tuple[str, ...] = ()
    text: str | None = None
    deleted: bool = False
    after: tuple[datetime, str] | None = None
    period: str | None = None  # YYYY-MM exactly, or YYYY for every month of the year
    doc_status: str | None = None  # new, processed or archived; none leaves the archive out
    source: str | None = None
    only_new: bool = False  # new since the viewer's last visit (needs a client)

    def without_status(self) -> FileQuery:
        return replace(self, statuses=(), after=None)

    def without_period(self) -> FileQuery:
        return replace(self, period=None, statuses=(), after=None)

    def without_folder(self) -> FileQuery:
        return replace(self, year=None, kind=None, statuses=(), after=None)
