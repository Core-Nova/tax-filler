"""Inputs and outputs of the permission decision (mirror of Kotlin PolicyModel, packages/authz)."""

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

RelationshipKind = Literal["owner", "delegate", "staff", "service", "member", "contact"]


@dataclass(frozen=True)
class Grant:
    """The delegation a delegated token was exchanged under; expires_at None means no end."""

    id: str
    scopes: frozenset[str]
    tax_years: frozenset[int]
    expires_at: datetime | None = None


@dataclass(frozen=True)
class Person:
    """A person token: sub is whose data it is for; actor (act.sub) acts under grant."""

    sub: str
    actor: str | None = None
    roles: frozenset[str] = frozenset()
    grant: Grant | None = None
    amr: frozenset[str] = frozenset()
    azp: str | None = None
    break_glass_ticket: str | None = None
    break_glass_subject: str | None = None
    ws: str | None = None  # active firm (token claim ws)
    ws_roles: frozenset[str] = frozenset()  # roles in it (ws_roles; firm role keys or contact)


@dataclass(frozen=True)
class Service:
    """A service calling with its own client token; name is the key of its set in SERVICE_SETS."""

    name: str


Subject = Person | Service


@dataclass(frozen=True)
class Resource:
    """What is asked about; owner None is a platform record, locked once being filed or filed."""

    type: str
    id: str
    owner: str | None = None
    tax_year: int | None = None
    locked: bool = False
    firm: str | None = None  # the firm that owns a firm record
    client: str | None = None  # the client group a firm record belongs to


@dataclass(frozen=True)
class DecisionContext:
    """The time (timezone-aware) and the grants revoked since their tokens were issued.

    For firm records also the service's projections: inactive_members (subs deactivated since
    their token was issued), restricted_clients (restricted client id to the subs assigned to it)
    and portal_access (contact sub to client id to the portal permissions the firm gave them).
    """

    now: Callable[[], datetime]
    revoked_grant_ids: frozenset[str] = field(default_factory=frozenset)
    inactive_members: frozenset[str] = field(default_factory=frozenset)
    restricted_clients: Mapping[str, frozenset[str]] = field(default_factory=dict)
    portal_access: Mapping[str, Mapping[str, frozenset[str]]] = field(default_factory=dict)


@dataclass(frozen=True)
class Allow:
    """Allowed via relationship by bundle; needs_second_approver: run the approval workflow."""

    relationship: RelationshipKind
    bundle: str
    needs_second_approver: bool = False


@dataclass(frozen=True)
class Deny:
    """Refused; reason is a DENY_REASONS key, for audit and logs, never for the client."""

    reason: str


Decision = Allow | Deny
