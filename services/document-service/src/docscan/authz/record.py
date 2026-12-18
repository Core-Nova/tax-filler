"""The decision record (event audit.decision.v1): one access decision for the audit trail.

Same shape as Kotlin ``DecisionRecords`` and TypeScript ``toDecisionRecord``; all three are checked
against contracts/permissions/decision-records.yaml. Ids and codes only: never a name, an
identifier or an amount. A resource id that is not a UUID is dropped (a caller could type anything).
``owner`` is the resource's owner (None for platform records) and ``firmId`` the firm a firm record
belongs to (None outside a firm, AX11); ``clientId`` the client group it belongs to (a UUID,
else None, AF28); all added to schemaVersion 1 as minor changes.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from docscan.authz.catalogue import ROLES, SERVICE_SETS
from docscan.authz.decide import USER_ROLES
from docscan.authz.model import Allow, Decision, Deny, Person, Resource, Service, Subject

SCHEMA_VERSION = 1
_UUID = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")


@dataclass(frozen=True)
class DecisionMeta:
    """Where and when it was decided: record id, time (timezone-aware), service and request."""

    decision_id: str
    time: datetime
    service: str
    request_id: str | None = None
    trace_id: str | None = None


@dataclass(frozen=True)
class DecisionSampling:
    """Which allows of an owner on their own data are kept; everything else always is."""

    owner_read_rate: float = 0.0
    owner_write_rate: float = 1.0


def format_time(time: datetime) -> str:
    """Milliseconds, UTC, always with the fraction: ``2026-11-29T10:15:30.123Z``."""
    utc = time.astimezone(UTC)
    return utc.strftime("%Y-%m-%dT%H:%M:%S.") + f"{utc.microsecond // 1000:03d}Z"


def _subject_id(subject: Subject) -> str:
    """The token ``sub``; a service is named by its client id (what its token's ``sub`` is)."""
    if isinstance(subject, Person):
        return subject.sub
    service_set = SERVICE_SETS.get(subject.name)
    return service_set.client_id if service_set is not None else subject.name


def to_decision_record(
    subject: Subject, permission: str, resource: Resource, decision: Decision, meta: DecisionMeta
) -> dict[str, Any]:
    """The event payload as a dict with every key present, in the contract's order."""
    allow = decision if isinstance(decision, Allow) else None
    return {
        "schemaVersion": SCHEMA_VERSION,
        "decisionId": meta.decision_id,
        "time": format_time(meta.time),
        "service": meta.service,
        "subject": _subject_id(subject),
        "actor": subject.actor if isinstance(subject, Person) else None,
        "relationship": allow.relationship if allow else None,
        "bundle": allow.bundle if allow else None,
        "permission": permission,
        "resourceType": resource.type,
        "resourceId": resource.id if _UUID.match(resource.id) else None,
        "owner": resource.owner,
        "firmId": resource.firm,
        "clientId": resource.client if resource.client and _UUID.match(resource.client) else None,
        "result": "allow" if allow else "deny",
        "reason": decision.reason if isinstance(decision, Deny) else None,
        "needsSecondApprover": allow.needs_second_approver if allow else False,
        "requestId": meta.request_id,
        "traceId": meta.trace_id,
    }


def is_read_permission(permission: str) -> bool:
    """A read has a ``read`` segment after the resource; the rest, reveal included, are writes."""
    return "read" in permission.split(".")[1:]


def keeps_record(record: dict[str, Any], draw: float, sampling: DecisionSampling) -> bool:
    """Kept for a draw in [0, 1): always, unless it is an owner's allow, then when draw < rate."""
    if record["result"] != "allow" or record["relationship"] != "owner":
        return True
    read = is_read_permission(record["permission"])
    return draw < (sampling.owner_read_rate if read else sampling.owner_write_rate)


def fails_closed(subject: Subject, decision: Decision) -> bool:
    """True when a lost record must refuse the request (503 audit_unavailable).

    Staff, delegates, custodians (AC01: an accountant working on a managed taxpayer's data) and
    firm members (AX05). A portal contact on their own client's
    data is like an owner: recorded, but a lost record does not refuse.
    """
    if isinstance(decision, Allow):
        return decision.relationship in ("delegate", "custodian", "staff", "member")
    if isinstance(subject, Service):
        return False
    member = subject.ws is not None and any(r != "contact" for r in subject.ws_roles)
    return (
        subject.actor is not None
        or any(role in ROLES and role not in USER_ROLES for role in subject.roles)
        or member
    )
