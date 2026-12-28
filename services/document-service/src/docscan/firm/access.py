"""Who may do what to a firm file (docscan.authz, resource ``file`` with firm and client) and the
access projection fed from events.

Members: reading takes ``client.read``, uploading and every change ``job.write`` (partner,
accountant, assistant). Portal contacts: reading takes ``portal.read`` and uploading
``portal.upload``, both only through a portal access to the file's client (and entity). A file of
another firm, of a client the member may not see, or one a contact may not see is 404; the
decision function's other deny reasons are 403 with the reason as ``code``. Every decision leaves
a decision record (``audit.decision.v1``, ``firmId`` set).
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any, NoReturn

import psycopg

from docscan.authz import Allow, Decision, DecisionContext, Deny, Resource, decide
from docscan.authz.catalogue import FIRM_ROLES
from docscan.authz.firm import CONTACT_ROLE
from docscan.flags import FIRM_FILES, FlagClient
from docscan.models.principal import Principal
from docscan.schemas.events import decode
from docscan.schemas.problems import ProblemError, not_found
from docscan.services.audit import DecisionAuditor

from .model import CHANGE_PERMISSION, Viewer
from .repository import AccessRepository

log = logging.getLogger("docscan.firm.access")

READ, UPLOAD, WRITE = "read", "upload", "write"
MEMBER_PERMISSIONS = {READ: "client.read", UPLOAD: CHANGE_PERMISSION, WRITE: CHANGE_PERMISSION}
CONTACT_PERMISSIONS = {READ: "portal.read", UPLOAD: "portal.upload", WRITE: CHANGE_PERMISSION}
RESOURCE_TYPE = "file"


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _at(payload: dict[str, Any]) -> datetime:
    """When the event happened; a payload without it is malformed (the contract requires it)."""
    return datetime.fromisoformat(payload["occurredAt"])


def is_contact(principal: Principal) -> bool:
    """A portal contact: ``contact`` in ws_roles and no firm role."""
    return CONTACT_ROLE in principal.ws_roles and not any(
        role in FIRM_ROLES for role in principal.ws_roles
    )


def viewer_of(principal: Principal) -> Viewer:
    sees = any(
        "client.restricted.read" in FIRM_ROLES[role].permissions
        for role in principal.ws_roles
        if role in FIRM_ROLES
    )
    return Viewer(principal.subject, is_contact(principal), sees)


class FileAccess:
    """Decides, records and refuses."""

    def __init__(
        self,
        access: AccessRepository,
        flags: FlagClient,
        audit: DecisionAuditor | None,
        now: Callable[[], datetime] = _utc_now,
    ):
        self.access, self.flags, self.audit, self._now = access, flags, audit, now

    def firm_of(self, principal: Principal) -> str:
        """The caller's firm when the module is on for it; else 404 (as if the route were not
        there)."""
        firm = principal.firm
        if firm is None or not self.flags.enabled(FIRM_FILES, firm):
            raise not_found("not_found")
        return firm

    def permission(self, principal: Principal, action: str) -> str:
        table = CONTACT_PERMISSIONS if is_contact(principal) else MEMBER_PERMISSIONS
        return table[action]

    def _context(
        self, principal: Principal, client: str | None, entity: str | None
    ) -> DecisionContext:
        firm = principal.firm or ""
        facts = self.access.facts(firm, principal.subject, client, entity)
        sub = principal.subject
        return DecisionContext(
            now=self._now,
            inactive_members=frozenset({sub}) if facts["inactive"] else frozenset(),
            restricted_clients={client: facts["restricted_members"]}
            if client is not None and facts["restricted_members"] is not None
            else {},
            portal_access={sub: {client: facts["portal_rights"]}}
            if client is not None and facts["portal_rights"] is not None
            else {},
        )

    def decision(
        self, principal: Principal, action: str, target: dict[str, Any]
    ) -> tuple[str, Resource, Decision]:
        """The decision on ``target`` (``id``, ``client``, ``entity``) without recording it."""
        resource = Resource(
            RESOURCE_TYPE, target.get("id") or "-", firm=principal.firm, client=target.get("client")
        )
        permission = self.permission(principal, action)
        context = self._context(principal, target.get("client"), target.get("entity"))
        return permission, resource, decide(principal.person(), permission, resource, context)

    def may(self, principal: Principal, action: str, target: dict[str, Any]) -> bool:
        """For the ``actions`` of a record: no decision record."""
        return isinstance(self.decision(principal, action, target)[2], Allow)

    def require(self, principal: Principal, action: str, target: dict[str, Any]) -> Allow:
        """Decides and records; 404 for not_found, 403 with the reason otherwise."""
        permission, resource, decision = self.decision(principal, action, target)
        self.record(principal, permission, resource, decision)
        if isinstance(decision, Deny):
            if decision.reason == "not_found":
                raise not_found("not_found")
            raise ProblemError(403, decision.reason, "Not allowed")
        return decision

    def require_permission(
        self, principal: Principal, permission: str, target: dict[str, Any]
    ) -> Allow:
        """AF28: a recorded decision on a permission other than the file actions, on the record
        ``target`` names (``type``, ``id``, ``client``): ``client.offboard`` on a client group for
        its export. 404 for not_found, 403 with the reason otherwise."""
        client = target.get("client")
        resource = Resource(
            target["type"], target.get("id") or "-", firm=principal.firm, client=client
        )
        decision = decide(
            principal.person(), permission, resource, self._context(principal, client, None)
        )
        self.record(principal, permission, resource, decision)
        if isinstance(decision, Deny):
            if decision.reason == "not_found":
                raise not_found("not_found")
            raise ProblemError(403, decision.reason, "Not allowed")
        return decision

    def refuse_unseen(self, principal: Principal, action: str, file_id: str) -> NoReturn:
        """A file the caller may not know exists: recorded as not_found, answered 404."""
        resource = Resource(RESOURCE_TYPE, file_id, firm=principal.firm)
        self.record(principal, self.permission(principal, action), resource, Deny("not_found"))
        raise not_found("not_found")

    def record(
        self, principal: Principal, permission: str, resource: Resource, decision: Decision
    ) -> None:
        if self.audit is not None:
            self.audit.record(principal, permission, resource, decision)


class AccessFollower:
    """Applies the events that feed the projection; a malformed or foreign payload is skipped."""

    def __init__(self, access: AccessRepository, prefixes: tuple[str, str]):
        self.access = access
        members, practice = prefixes
        self.handlers: dict[str, Callable[[dict[str, Any]], None]] = {
            f"{members}.member.joined.v1": self._joined,
            f"{members}.member.deactivated.v1": self._deactivated,
            f"{practice}.client.access_changed.v1": self._client_access,
            f"{practice}.portal.access_changed.v1": self._portal_access,
        }

    def handle(self, subject: str, data: bytes) -> bool:
        """True when the payload was applied, False when it was skipped."""
        handler = self.handlers.get(subject)
        if handler is None:
            return False
        try:
            payload = decode(subject, data)
            handler(payload)
        except (ValueError, KeyError, TypeError, UnicodeDecodeError, psycopg.DataError):
            log.warning("skipped an access event", extra={"ctx": {"subject": subject}})
            return False
        return True

    def _joined(self, p: dict[str, Any]) -> None:
        self.access.member_status_changed(p["firmId"], p["userId"], True, _at(p))

    def _deactivated(self, p: dict[str, Any]) -> None:
        self.access.member_status_changed(p["firmId"], p["userId"], False, _at(p))

    def _client_access(self, p: dict[str, Any]) -> None:
        members = [str(m) for m in p["memberIds"]]
        self.access.client_access_changed(
            p["firmId"], p["clientId"], bool(p["restricted"]), members, _at(p)
        )

    def _portal_access(self, p: dict[str, Any]) -> None:
        self.access.portal_access_changed(p["firmId"], p, _at(p))
