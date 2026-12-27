"""``GET /v1/document-types`` (TX05, flag ``documents.type_registry``): the country's registry of
document types (:mod:`docscan.doctypes`) for anyone signed in. Reference data: the same for every
caller, nothing of a person or a firm in it, so no permission is asked and no decision recorded.
The targeting key is the active firm, else the taxpayer (token ``sub``)."""

from __future__ import annotations

from typing import Any

from docscan.doctypes import DocType, DocTypeRegistry
from docscan.flags import TYPE_REGISTRY, FlagClient
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError, not_found


def _view(t: DocType) -> dict[str, Any]:
    return {
        "docType": t.key,
        "title": dict(t.title),
        "help": dict(t.help),
        "group": t.group,
        "use": t.use,
        "sensitivity": t.sensitivity,
        "retention": {
            "years": t.retention.years,
            "verify": t.retention.verify,
            "basis": list(t.retention.basis),
        },
        "kinds": list(t.kinds),
        "feeds": {"services": list(t.feeds.services), "forms": list(t.feeds.forms)},
        "state": t.state,
        "verify": t.verify,
        "aliases": list(t.aliases),
    }


class DocumentTypeService:
    def __init__(self, registry: DocTypeRegistry, flags: FlagClient):
        self.registry, self.flags = registry, flags

    def page(self, principal: Principal, group: str | None, kind: str | None) -> dict[str, Any]:
        """The contract's ``DocumentTypesPage``. 404 with the flag off or in a country without a
        registry; 400 ``validation_failed`` for a group the registry does not have."""
        subject = principal.firm or principal.subject
        if not self.registry.types or not self.flags.enabled(TYPE_REGISTRY, subject):
            raise not_found("not_found")
        if group is not None and group not in {key for key, _ in self.registry.groups}:
            raise ProblemError(400, "validation_failed", "Unknown group")
        return {
            "country": self.registry.country,
            "version": self.registry.version,
            "groups": [{"key": key, "title": dict(title)} for key, title in self.registry.groups],
            "items": [_view(t) for t in self.registry.select(group, kind)],
        }
