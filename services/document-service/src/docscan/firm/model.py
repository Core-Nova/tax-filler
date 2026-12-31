"""Firm files: kinds, sources, the state machine and the query and history models (AX11).

A file belongs to one client group (and optionally one entity of it), one year and one kind; the
folders a firm sees are year and kind. Statuses follow the firm demo's Documents screen:
``uploading`` (ticket given, bytes not checked yet) -> ``to_sort`` (no kind yet) or ``received``
-> ``reviewed`` -> ``booked`` (locked: ``file_booked``); side states ``unreadable`` and
``not_needed``; ``rejected`` when the upload was not an acceptable file.

:data:`FILES` holds the moves a member makes through ``/transitions``; :data:`ARRIVALS` the moves
the service makes itself (an upload checked, the sorting rules placing a file), which no member is
offered. ``GET /v1/record-kinds`` (AF52) serves both from these tables: :func:`record_kinds`.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime
from typing import Any

from docscan.schemas.problems import ProblemError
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
DOC_TYPE_PATTERN = r"^[a-z][a-z0-9_]{0,63}$"  # a key of the document type registry (TX21)
UPLOADING, TO_SORT, RECEIVED, BOOKED, REJECTED = (
    "uploading",
    "to_sort",
    "received",
    "booked",
    "rejected",
)
LOCK_BOOKED = "file_booked"
FILE_TYPE = "file"
CHANGE_PERMISSION = "job.write"  # uploading and every change of a file (members)
UPLOAD_CHECKED = "upload.checked"  # POST /v1/files/{id}/complete checked the bytes
SORTING_RULES = "sorting.rules"  # AF12: the template rules placed a file that came without a kind

# V23, no tipping-off (ЗМИП чл. 80 [verify]): why a file is confidential. ``firm``: a member marked
# it and may unmark it; ``aml_evidence``: attached to an anti-money-laundering file, it stays so.
CONFIDENTIAL_REASONS = ("firm", "aml_evidence")
MARKED, AML_EVIDENCE = CONFIDENTIAL_REASONS


def on_hold(row: dict[str, Any]) -> bool:
    """L1-12: attached to an anti-money-laundering file that compliance-service has not let go of.
    Nothing deletes such a file for good; answers and reports only say that it is held."""
    return row["confidential_reason"] == AML_EVIDENCE and row["aml_released_at"] is None


def confidential_problem() -> ProblemError:
    """409 ``file_confidential``: a confidential file is never shared with a portal contact."""
    return ProblemError(409, "file_confidential", "A confidential file cannot be shared")


TONES = {
    "uploading": "info",
    "to_sort": "warning",
    "received": "info",
    "reviewed": "info",
    "booked": "success",
    "unreadable": "danger",
    "not_needed": "neutral",
    "rejected": "danger",
}

FILES = StateMachine(
    tones=TONES,
    permission=CHANGE_PERMISSION,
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

ARRIVALS = StateMachine(
    tones=TONES,
    permission=CHANGE_PERMISSION,
    moves={
        "uploading": (
            Move("accept", "received", automatic=UPLOAD_CHECKED),
            Move("await_sort", "to_sort", automatic=UPLOAD_CHECKED),
            Move("reject", "rejected", automatic=UPLOAD_CHECKED),
        ),
        "to_sort": (Move("classify", "received", automatic=SORTING_RULES),),
    },
)


def record_kinds() -> list[dict[str, Any]]:
    """The lifecycles this service owns (``RecordKindLifecycle``, AF52): a file starts
    ``uploading`` (an e-mail attachment, AF14a, is created at ``to_sort``)."""
    return [FILES.lifecycle(FILE_TYPE, UPLOADING, (ARRIVALS,))]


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
