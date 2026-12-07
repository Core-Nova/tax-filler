"""Relationships a person has to a firm record (AX01; contracts/permissions/README.md, Firms).

Only a person acting in person (no actor) whose active firm (ws) is the record's firm has any.
member: one candidate per firm role in ws_roles, in catalogue order, with that role's bundle; a
restricted client is visible only to the members assigned to it and to roles holding
client.restricted.read. contact: ws_roles holds contact and the firm gave portal access to the
record's client; the bundle is the contact bundle narrowed to those rights.
"""

from dataclasses import dataclass

from docscan.authz.catalogue import FIRM_ROLES, RELATIONSHIPS
from docscan.authz.model import DecisionContext, Person, RelationshipKind, Resource

CONTACT_ROLE = "contact"


@dataclass(frozen=True)
class Candidate:
    """One relationship the subject has to the resource, with what its bundle holds."""

    kind: RelationshipKind
    bundle: str
    permissions: frozenset[str]
    conditional: dict[str, str]

    def covers(self, permission: str) -> bool:
        return permission in self.permissions or permission in self.conditional


def _members(subject: Person, resource: Resource, context: DecisionContext) -> list[Candidate]:
    roles = [role for role in FIRM_ROLES if role in subject.ws_roles]
    assigned = None if resource.client is None else context.restricted_clients.get(resource.client)
    sees_restricted = any("client.restricted.read" in FIRM_ROLES[r].permissions for r in roles)
    if assigned is not None and subject.sub not in assigned and not sees_restricted:
        return []
    return [
        Candidate("member", r, FIRM_ROLES[r].permissions, FIRM_ROLES[r].conditional) for r in roles
    ]


def _contact(subject: Person, resource: Resource, context: DecisionContext) -> Candidate | None:
    if CONTACT_ROLE not in subject.ws_roles or resource.client is None:
        return None
    rights = context.portal_access.get(subject.sub, {}).get(resource.client)
    if rights is None:
        return None
    return Candidate("contact", "contact", RELATIONSHIPS["contact"].permissions & rights, {})


def firm_candidates(
    subject: Person, resource: Resource, context: DecisionContext
) -> list[Candidate]:
    """Member and contact candidates of a person on a firm record."""
    if subject.actor is not None or subject.ws is None or subject.ws != resource.firm:
        return []
    contact = _contact(subject, resource, context)
    return _members(subject, resource, context) + ([] if contact is None else [contact])


def partner_only(permission: str) -> bool:
    """Only the partner role holds the permission among the firm roles."""
    holders = [role for role, bundle in FIRM_ROLES.items() if permission in bundle.permissions]
    return holders == ["partner"]


def inactive_reason(subject: Person, context: DecisionContext, match: Candidate) -> str | None:
    """A member or contact deactivated after their token was issued is refused at once."""
    if match.kind in ("member", "contact") and subject.sub in context.inactive_members:
        return "member_inactive"
    return None
