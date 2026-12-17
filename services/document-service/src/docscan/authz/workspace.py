"""The accountant-workspace side of the decision (AC04; contracts/permissions/README.md).

custodian: an exchanged token without a grant whose sub is the record's taxpayer, on a record held
by a workspace; a token naming another workspace in ws is refused with workspace_mismatch.
workspace: a person in person whose ws (without ws_roles: their own, never a firm) holds the record.
everyone: any person, only on reference-data records (EVERYONE_TYPES: jurisdiction packs) with no
owner, firm or workspace; never on a case, document or account, even one without an owner.
"""

from docscan.authz.catalogue import PERMISSIONS, RELATIONSHIPS
from docscan.authz.firm import Candidate
from docscan.authz.model import (
    ACCOUNTANT_TIER,
    DecisionContext,
    Person,
    RelationshipKind,
    Resource,
    Subject,
)

# Refused on a closed jurisdiction for every relationship but staff (admins read draft packs).
JURISDICTION_PERMISSIONS: frozenset[str] = frozenset({"case.create", "jurisdiction.pack.read"})

# Resource types that are platform reference data, the only records everyone applies to.
EVERYONE_TYPES: frozenset[str] = frozenset({"jurisdiction_pack"})


def _candidate(kind: RelationshipKind) -> Candidate:
    bundle = RELATIONSHIPS[kind]
    return Candidate(kind, kind, bundle.permissions, bundle.conditional)


def _accountant_tier(subject: Person) -> bool:
    return subject.tier == ACCOUNTANT_TIER


def custodian_candidate(subject: Person, resource: Resource) -> Candidate | None:
    owns_record = resource.owner is not None and subject.sub == resource.owner
    exchanged = subject.actor is not None and subject.grant is None
    if not exchanged or subject.ws is None or not owns_record or resource.workspace is None:
        return None
    return _candidate("custodian")


def workspace_candidate(subject: Person, resource: Resource) -> Candidate | None:
    own = subject.ws is not None and not subject.ws_roles and subject.ws == resource.workspace
    return _candidate("workspace") if subject.actor is None and own else None


def everyone_candidate(resource: Resource) -> Candidate | None:
    unowned = resource.owner is None and resource.firm is None and resource.workspace is None
    platform = unowned and resource.type in EVERYONE_TYPES
    return _candidate("everyone") if platform else None


def tier_required(subject: Subject, permission: str) -> bool:
    """A personal account asking for a workspace permission needs the accountant tier first."""
    return (
        isinstance(subject, Person)
        and PERMISSIONS[permission].audience == "workspace"
        and not _accountant_tier(subject)
    )


def mismatch_reason(subject: Person, resource: Resource, match: Candidate) -> str | None:
    if match.kind == "custodian" and subject.ws != resource.workspace:
        return "workspace_mismatch"
    return None


def jurisdiction_reason(permission: str, resource: Resource, match: Candidate) -> str | None:
    checked = permission in JURISDICTION_PERMISSIONS and match.kind != "staff"
    return "jurisdiction_not_open" if checked and not resource.jurisdiction_open else None


def condition_reason(
    condition: str | None, subject: Person, context: DecisionContext
) -> str | None:
    """The reason of tierAccountant and slotAvailable, or None when they hold."""
    if condition == "tierAccountant":
        return None if _accountant_tier(subject) else "tier_required"
    if condition == "slotAvailable":
        available = context.slots is not None and context.slots.available
        return None if available else "slot_limit_reached"
    return None
