"""TX21: the document type of a firm file and papers with special data.

The type is the one a member chose (``doc_type``), else the sorting rules' guess
(``sort_doc_type``). When the country's registry (:mod:`docscan.doctypes`) says a type holds
special data (health, offences: sensitivity ``special``), the file is still listed with its name,
client and folder, but what is in the paper opens only

* after the caller asks for it by name (``?show=special``; without it 428
  ``special_data_confirmation_required``), and
* for a member whose role has ``client.special.read`` (partner, accountant).

That second decision is recorded like every other one (``audit.decision.v1`` with the permission
and the file's id) and a lost record refuses the request, so each opening leaves an access record.
A portal contact is not asked: they see only files shared with them and their own uploads
(:mod:`docscan.firm.access`).
"""

from __future__ import annotations

from typing import Any

from docscan.doctypes import DocTypeRegistry
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError

from .access import RESOURCE_TYPE, FileAccess, is_contact

SPECIAL = "special"
PERMISSION = "client.special.read"


class FileTypes:
    """What the registry says about a firm file, and who may open a paper with special data."""

    def __init__(self, registry: DocTypeRegistry, access: FileAccess):
        self.registry, self.access = registry, access

    def canonical(self, key: str | None) -> str | None:
        """The registry's key of a chosen type (an alias gives its type); 422 for an unknown one."""
        if key is None:
            return None
        found = self.registry.get(key)
        if found is None:
            raise ProblemError(422, "unknown_doc_type", "Not a document type of the registry")
        return found.key

    def is_special_type(self, key: str | None) -> bool:
        found = self.registry.get(key) if key else None
        return found is not None and found.sensitivity == SPECIAL

    def is_special(self, row: dict[str, Any]) -> bool:
        """By the member's choice, else by the rules' guess."""
        return self.is_special_type(row.get("doc_type") or row.get("sort_doc_type"))

    def open(self, principal: Principal, row: dict[str, Any], show: str | None) -> None:
        """Lets the caller see what is in the file, or refuses; nothing to decide for a file
        without special data and for a portal contact."""
        if not self.is_special(row) or is_contact(principal):
            return
        if show != SPECIAL:
            raise ProblemError(
                428, "special_data_confirmation_required", "Ask for the special data by name"
            )
        self.require(principal, row)

    def require(self, principal: Principal, row: dict[str, Any]) -> None:
        """The recorded decision on ``client.special.read`` for this file."""
        client = str(row["client_id"]) if row["client_id"] else None
        target = {"type": RESOURCE_TYPE, "id": str(row["id"]), "client": client}
        self.access.require_permission(principal, PERMISSION, target)

    def may_unmark(self, principal: Principal, row: dict[str, Any], wanted: str | None) -> None:
        """Another type that lifts the protection is a way to the same data: it takes the same
        permission."""
        after = {**row, "doc_type": wanted}
        if self.is_special(row) and not self.is_special(after) and not is_contact(principal):
            self.require(principal, row)
