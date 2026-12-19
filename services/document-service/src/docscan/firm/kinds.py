"""``GET /v1/record-kinds`` (AF52): the lifecycles of the record types this service owns, built
from the tables the code enforces (:data:`~docscan.firm.model.FILES` and
:data:`~docscan.firm.model.ARRIVALS`), so the BFF's Workflows page keeps no copy. The same for
every firm and not behind a flag: it is code. Any member of the active firm may read it
(``firm.read``, decided on the token's ``sub`` and recorded); a portal contact is refused."""

from __future__ import annotations

from typing import Any

from docscan.authz import Deny, Resource
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError

from .access import FileAccess, is_contact
from .model import record_kinds

PERMISSION = "firm.read"
FIRM_TYPE = "firm"
DENIED = "permission_missing"


class RecordKindService:
    """Decides who reads the lifecycles and serves them."""

    def __init__(self, access: FileAccess):
        self.access = access

    def page(self, principal: Principal) -> dict[str, Any]:
        """The contract's ``RecordKindsPage``; 403 ``permission_missing`` without an active firm,
        for a portal contact (recorded) and for a member without ``firm.read``."""
        firm = principal.firm
        if firm is None:
            raise ProblemError(403, DENIED, "Not a member of a firm")
        if is_contact(principal):  # the firm's decision would hide it (404); the page is no secret
            resource = Resource(FIRM_TYPE, firm, firm=firm)
            self.access.record(principal, PERMISSION, resource, Deny(DENIED))
            raise ProblemError(403, DENIED, "Members only")
        self.access.require_permission(principal, PERMISSION, {"type": FIRM_TYPE, "id": firm})
        return {"kinds": record_kinds()}
