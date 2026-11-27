"""Permission catalogue and decision function (contracts/permissions); catalogue.py is generated."""

from docscan.authz.decide import WRITE_PERMISSIONS, decide
from docscan.authz.model import (
    Allow,
    Decision,
    DecisionContext,
    Deny,
    Grant,
    Person,
    RelationshipKind,
    Resource,
    Service,
    Subject,
)

__all__ = [
    "WRITE_PERMISSIONS",
    "Allow",
    "Decision",
    "DecisionContext",
    "Deny",
    "Grant",
    "Person",
    "RelationshipKind",
    "Resource",
    "Service",
    "Subject",
    "decide",
]
