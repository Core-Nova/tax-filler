"""The record pattern of the firm services (libs/records), the few pieces document-service needs.

Wire shapes are the ``RecordEnvelope``, ``RecordPage`` and ``HistoryLine`` of
contracts/openapi/document.yaml (copied from practice.yaml). Problems match libs/records:
428 ``if_match_required``, 409 ``record_changed`` (``currentVersion``), 409 ``record_locked``
(``lockReason``), 409 ``transition_not_allowed``. Pure: no I/O.
"""

from __future__ import annotations

import base64
import binascii
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from docscan.schemas.problems import ProblemError

TONES = ("neutral", "info", "success", "warning", "danger")
_TAG = re.compile(r'^(W/)?"([1-9][0-9]{0,8})"$')


# ------------------------------------------------------------------------------ versions
def etag(version: int) -> str:
    return f'"{version}"'


def if_match_version(header: str | None) -> int:
    """The version in ``If-Match`` (``"7"``, a weak tag reads the same); 428 when missing."""
    match = _TAG.match((header or "").strip())
    if match is None:
        raise ProblemError(428, "if_match_required", "Send If-Match with the version you read")
    return int(match.group(2))


def require_version(header: str | None, current: int) -> None:
    """409 ``record_changed`` with ``currentVersion`` when the caller read another version."""
    if if_match_version(header) != current:
        raise ProblemError(
            409, "record_changed", "The record changed", extra={"currentVersion": current}
        )


def require_unlocked(lock: Mapping[str, Any] | None) -> None:
    """409 ``record_locked`` with ``lockReason``: booked, issued or sent records never change."""
    if lock is not None:
        raise ProblemError(
            409, "record_locked", "The record is locked", extra={"lockReason": lock["reason"]}
        )


# ------------------------------------------------------------------------------ merge patch
def merge_patch(
    target: Mapping[str, Any], patch: Mapping[str, Any]
) -> tuple[dict[str, Any], list[str]]:
    """JSON Merge Patch (RFC 7396) of a flat ``data`` object: ``None`` removes a field. Returns the
    result and the names of the fields whose value changed, sorted (history keeps names only)."""
    result = dict(target)
    for key, value in patch.items():
        if value is None:
            result.pop(key, None)
        else:
            result[key] = value
    changed = sorted(k for k in set(target) | set(result) if target.get(k) != result.get(k))
    return result, changed


# ------------------------------------------------------------------------------ state machine
PERMISSION_MISSING = "permission_missing"
NO_TONE, UNKNOWN_INITIAL = "statuses without a tone", "unknown initial status"


class MachineDefinitionError(ValueError):
    """A state machine declared wrong: a status without a tone, an unknown initial status."""

    def __init__(self, what: str, statuses: list[str]):
        super().__init__(f"{what}: {statuses}")


@dataclass(frozen=True)
class Move:
    """A transition: action ``key``, target status ``to``, the fields it asks for. ``automatic``
    marks a move only the service makes and names what makes it (an upload checked, the sorting
    rules): a member is never offered it and is refused with ``permission_missing``."""

    key: str
    to: str
    input: tuple[str, ...] = ()
    automatic: str | None = None


@dataclass(frozen=True)
class StateMachine:
    """Statuses with their tones and the moves out of each; every move needs ``permission`` (a
    catalogue key; the service still asks its access decision for it)."""

    tones: Mapping[str, str]
    moves: Mapping[str, tuple[Move, ...]] = field(default_factory=dict)
    permission: str = ""

    def __post_init__(self) -> None:
        unknown = {m.to for ms in self.moves.values() for m in ms} | set(self.moves)
        unknown -= set(self.tones)
        if unknown:
            raise MachineDefinitionError(NO_TONE, sorted(unknown))

    def status(self, key: str) -> dict[str, str]:
        return {"key": key, "tone": self.tones.get(key, "neutral")}

    def actions(self, status: str) -> list[dict[str, Any]]:
        """The member moves out of ``status`` (automatic ones are never offered)."""
        out: list[dict[str, Any]] = []
        for m in self.moves.get(status, ()):
            if m.automatic is not None:
                continue
            action: dict[str, Any] = {"key": m.key, "kind": "transition", "to": m.to}
            if m.input:
                action["input"] = list(m.input)
            out.append(action)
        return out

    def move(self, status: str, to: str, system: bool = False) -> Move:
        """The move from ``status`` to ``to``; 409 ``transition_not_allowed`` when there is none,
        403 ``permission_missing`` when a member (not ``system``) asks for an automatic one."""
        for m in self.moves.get(status, ()):
            if m.to == to:
                if m.automatic is not None and not system:
                    raise ProblemError(403, PERMISSION_MISSING, "Only the service makes this move")
                return m
        raise ProblemError(409, "transition_not_allowed", "That move is not allowed now")

    def pairs(self) -> set[tuple[str, str]]:
        """Every (from, to) this machine has a move for."""
        return {(start, m.to) for start, ms in self.moves.items() for m in ms}

    def lifecycle(
        self, record_type: str, initial: str, more: tuple[StateMachine, ...] = ()
    ) -> dict[str, Any]:
        """The contract's ``RecordKindLifecycle`` (``GET /v1/record-kinds``, AF52): ``initial``
        first, then the other statuses in the order of ``tones``; the moves of this machine, then
        those of ``more`` (moves the service makes outside ``/transitions``), one entry per key and
        target with every status it leaves from; terminal where no move leaves. The very tables
        :meth:`move` reads, never a copy."""
        if initial not in self.tones:
            raise MachineDefinitionError(UNKNOWN_INITIAL, [record_type, initial])
        transitions: list[dict[str, Any]] = []
        for machine in (self, *more):
            transitions += machine.lifecycle_moves()
        left = {start for t in transitions for start in t["from"]}
        order = [initial, *(k for k in self.tones if k != initial)]
        return {
            "type": record_type,
            "initialStatus": initial,
            "statuses": [
                {"key": k, "tone": self.tones[k], "terminal": k not in left} for k in order
            ],
            "transitions": transitions,
        }

    def lifecycle_moves(self) -> list[dict[str, Any]]:
        """This machine's moves as ``LifecycleTransition``s, in table order."""
        merged: dict[tuple[str, str, str | None], dict[str, Any]] = {}
        for start, ms in self.moves.items():
            for m in ms:
                entry = merged.setdefault((m.key, m.to, m.automatic), _transition(self, m))
                entry["from"].append(start)
        return list(merged.values())


def _transition(machine: StateMachine, move: Move) -> dict[str, Any]:
    entry: dict[str, Any] = {
        "key": move.key,
        "from": [],
        "to": move.to,
        "permission": machine.permission,
        "input": list(move.input),
    }
    if move.automatic is not None:
        entry["automatic"] = move.automatic
    return entry


# ------------------------------------------------------------------------------ wire shapes
def iso(value: datetime | None) -> str | None:
    return value.isoformat().replace("+00:00", "Z") if value is not None else None


@dataclass(frozen=True)
class Envelope:
    """One record on the wire; ``to_json`` gives the contract's ``RecordEnvelope``."""

    id: str
    type: str
    version: int
    firm_id: str
    data: Mapping[str, Any]
    status: Mapping[str, str]
    actions: list[dict[str, Any]]
    lock: Mapping[str, Any] | None
    links: Mapping[str, str]
    created_at: datetime | None = None
    updated_at: datetime | None = None

    def to_json(self) -> dict[str, Any]:
        body: dict[str, Any] = {
            "id": self.id,
            "type": self.type,
            "version": self.version,
            "firmId": self.firm_id,
            "data": dict(self.data),
            "status": dict(self.status),
            "actions": self.actions,
            "lock": dict(self.lock) if self.lock is not None else None,
            "links": dict(self.links),
        }
        if self.created_at is not None:
            body["createdAt"] = iso(self.created_at)
        if self.updated_at is not None:
            body["updatedAt"] = iso(self.updated_at)
        return body


def history_line(row: Mapping[str, Any]) -> dict[str, Any]:
    """A ``record_activity`` row as a ``HistoryLine``: field names, never values."""
    line: dict[str, Any] = {"at": iso(row["at"]), "actorId": row["actor_id"], "kind": row["kind"]}
    for column, name in (("from_status", "from"), ("to_status", "to"), ("note", "note")):
        if row.get(column):
            line[name] = row[column]
    if row.get("changes"):
        line["changes"] = list(row["changes"])
    return line


# ------------------------------------------------------------------------------ cursors
def encode_cursor(at: datetime, record_id: str) -> str:
    """An opaque keyset cursor (time and id of the last row of a page)."""
    return base64.urlsafe_b64encode(f"{at.isoformat()}|{record_id}".encode()).decode()


def decode_cursor(cursor: str | None) -> tuple[datetime, str] | None:
    """The keyset of a cursor; 400 ``invalid_cursor`` when it is not one of ours."""
    if not cursor:
        return None
    try:
        at, _, record_id = base64.urlsafe_b64decode(cursor.encode()).decode().partition("|")
        parsed = datetime.fromisoformat(at)
    except (ValueError, binascii.Error, UnicodeDecodeError):
        raise ProblemError(400, "invalid_cursor", "The cursor is not valid") from None
    if not record_id or parsed.tzinfo is None:
        raise ProblemError(400, "invalid_cursor", "The cursor is not valid")
    return parsed, record_id
