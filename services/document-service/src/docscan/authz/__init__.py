"""Permission catalogue, decision function and decision records (contracts/permissions).

catalogue.py is generated.
"""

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
    SlotFacts,
    Subject,
)
from docscan.authz.record import (
    DecisionMeta,
    DecisionSampling,
    fails_closed,
    is_read_permission,
    keeps_record,
    to_decision_record,
)

__all__ = [
    "WRITE_PERMISSIONS",
    "Allow",
    "Decision",
    "DecisionContext",
    "DecisionMeta",
    "DecisionSampling",
    "Deny",
    "Grant",
    "Person",
    "RelationshipKind",
    "Resource",
    "Service",
    "SlotFacts",
    "Subject",
    "decide",
    "fails_closed",
    "is_read_permission",
    "keeps_record",
    "to_decision_record",
]
