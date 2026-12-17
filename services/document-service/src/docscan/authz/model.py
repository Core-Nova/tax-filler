"""Inputs and outputs of the permission decision (mirror of Kotlin PolicyModel, packages/authz)."""

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

RelationshipKind = Literal[
    "owner",
    "delegate",
    "staff",
    "service",
    "member",
    "contact",
    "custodian",
    "workspace",
    "everyone",
]

# What a grant covers when its token names no country: Bulgaria, the first jurisdiction.
DEFAULT_GRANT_COUNTRIES: frozenset[str] = frozenset({"BG"})

# The tier claim value of an accountant-tier account (AC02).
ACCOUNTANT_TIER = "accountant"


@dataclass(frozen=True)
class Grant:
    """The delegation a delegated token was exchanged under; expires_at None means no end.

    countries: the jurisdictions it covers (ISO 3166-1 alpha-2), Bulgaria when the token names none.
    """

    id: str
    scopes: frozenset[str]
    tax_years: frozenset[int]
    expires_at: datetime | None = None
    countries: frozenset[str] = DEFAULT_GRANT_COUNTRIES


@dataclass(frozen=True)
class Person:
    """A person token: sub is whose data it is for; actor (act.sub) acts under grant.

    tier: the acting person's tier (tier, or act.tier when exchanged; AC02), None reads as personal.
    A ws without ws_roles is an own or custodian one: pass it only once membership is checked.
    """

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
    tier: str | None = None


@dataclass(frozen=True)
class Service:
    """A service calling with its own client token; name is the key of its set in SERVICE_SETS."""

    name: str


Subject = Person | Service


@dataclass(frozen=True)
class Resource:
    """What is asked about; owner None is a platform record, locked once being filed or filed.

    AC04: country is the record's jurisdiction; workspace the workspace that holds it (a managed
    taxpayer's custodian workspace, or the workspace itself); jurisdiction_open whether its country
    and year are open, read only for case.create and jurisdiction.pack.read.
    """

    type: str
    id: str
    owner: str | None = None
    tax_year: int | None = None
    locked: bool = False
    firm: str | None = None  # the firm that owns a firm record
    client: str | None = None  # the client group a firm record belongs to
    country: str | None = None
    workspace: str | None = None
    jurisdiction_open: bool = False


@dataclass(frozen=True)
class SlotFacts:
    """A workspace's client slots for a season: used of limit; held if the taxpayer has one."""

    used: int
    limit: int
    held: bool = False

    @property
    def available(self) -> bool:
        return self.held or self.used < self.limit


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
    slots: SlotFacts | None = None  # for case.create by a custodian or delegate; None is refused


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
