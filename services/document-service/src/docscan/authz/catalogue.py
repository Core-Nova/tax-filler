"""GENERATED from contracts/permissions/catalogue.yaml by scripts/authz-gen.mjs. Do not edit:
change the catalogue and run `pnpm authz:gen`.
"""

# ruff: noqa: E501

from dataclasses import dataclass, field
from typing import Final


@dataclass(frozen=True)
class Permission:
    """One permission; in_person: only the owner in person (services are exempt)."""

    key: str
    description: str
    audience: str
    in_person: bool


@dataclass(frozen=True)
class Bundle:
    """A named set of permissions; conditional ones hold only while their condition holds."""

    description: str
    permissions: frozenset[str]
    conditional: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class ServiceSet:
    """What a service may do with its own client token; registered: identity-service issues it."""

    client_id: str
    registered: bool
    permissions: frozenset[str]


PERMISSIONS: Final[dict[str, Permission]] = {
    "case.read": Permission(
        key="case.read",
        description="Read a tax case, its answers and its computed result",
        audience="user",
        in_person=False,
    ),
    "case.write": Permission(
        key="case.write",
        description="Change the answers and data of a tax case",
        audience="user",
        in_person=False,
    ),
    "case.personal.reveal": Permission(
        key="case.personal.reveal",
        description="See personal identifiers in full (EGN, IBAN) instead of masked",
        audience="user",
        in_person=True,
    ),
    "case.manage": Permission(
        key="case.manage",
        description="Open a new tax case or abandon one",
        audience="user",
        in_person=True,
    ),
    "document.read": Permission(
        key="document.read",
        description="Read uploaded documents, their pages and scan results",
        audience="user",
        in_person=False,
    ),
    "document.upload": Permission(
        key="document.upload",
        description="Upload, replace or delete a document in a case",
        audience="user",
        in_person=False,
    ),
    "filing.prepare": Permission(
        key="filing.prepare",
        description="Prepare a return from a case (form rows, PDF preview)",
        audience="user",
        in_person=False,
    ),
    "filing.approve": Permission(
        key="filing.approve",
        description="Approve a prepared return as correct",
        audience="user",
        in_person=True,
    ),
    "filing.submit": Permission(
        key="filing.submit",
        description="Submit an approved return to the tax authority",
        audience="user",
        in_person=True,
    ),
    "account.delete": Permission(
        key="account.delete",
        description="Delete the account and erase its data",
        audience="user",
        in_person=True,
    ),
    "account.export": Permission(
        key="account.export",
        description="Download all data of the account",
        audience="user",
        in_person=True,
    ),
    "account.manage": Permission(
        key="account.manage",
        description="Read and change own sign-in settings (profile, second factor, sessions)",
        audience="user",
        in_person=True,
    ),
    "grant.create": Permission(
        key="grant.create",
        description="Give an accountant access to own cases",
        audience="user",
        in_person=True,
    ),
    "grant.revoke": Permission(
        key="grant.revoke",
        description="End a grant of access",
        audience="user",
        in_person=False,
    ),
    "grant.read.own": Permission(
        key="grant.read.own",
        description="List the grants and invitations one gave or holds",
        audience="user",
        in_person=False,
    ),
    "grant.accept": Permission(
        key="grant.accept",
        description="Accept an invitation to act for a client (accountant in person)",
        audience="user",
        in_person=True,
    ),
    "grant.use": Permission(
        key="grant.use",
        description="Act for the client under a grant (exchange for a delegated token)",
        audience="user",
        in_person=False,
    ),
    "audit.read.own": Permission(
        key="audit.read.own",
        description="Read the audit trail of own data",
        audience="user",
        in_person=False,
    ),
    "admin.users.read": Permission(
        key="admin.users.read",
        description="Look up user accounts in the admin panel (no tax data)",
        audience="staff",
        in_person=False,
    ),
    "admin.users.roles": Permission(
        key="admin.users.roles",
        description="Change the roles of a user account",
        audience="staff",
        in_person=False,
    ),
    "breakglass.request": Permission(
        key="breakglass.request",
        description="Ask for a break-glass session on one user's data (ticket and reason)",
        audience="staff",
        in_person=False,
    ),
    "breakglass.approve": Permission(
        key="breakglass.approve",
        description="Approve or reject another staff member's break-glass request",
        audience="staff",
        in_person=False,
    ),
    "admin.flags.write": Permission(
        key="admin.flags.write",
        description="Change feature flag overrides",
        audience="staff",
        in_person=False,
    ),
    "admin.system.versions": Permission(
        key="admin.system.versions",
        description="Read the version of every service and any drift (no personal data)",
        audience="staff",
        in_person=False,
    ),
    "admin.rulepacks.publish": Permission(
        key="admin.rulepacks.publish",
        description="Publish a tax-engine rule pack version",
        audience="staff",
        in_person=False,
    ),
    "usage.read": Permission(
        key="usage.read",
        description="Read usage counters (no personal data)",
        audience="staff",
        in_person=False,
    ),
    "audit.read.all": Permission(
        key="audit.read.all",
        description="Read the audit trail of every user",
        audience="staff",
        in_person=False,
    ),
}

CONDITIONS: Final[dict[str, str]] = {
    "secondApprover": "A second staff member approves before the action takes effect",
    "breakGlass": "Only in a recorded break-glass session for the record's owner, read only",
    "ownGrant": "Only on the grant the caller's delegated token was exchanged under",
}

ROLES: Final[dict[str, Bundle]] = {
    "TAX_USER": Bundle(
        description="A person filing their own return; data access comes from the owner relationship",
        permissions=frozenset({}),
        conditional={},
    ),
    "ACCOUNTANT": Bundle(
        description="A tax user who may hold grants from clients (the delegate relationship)",
        permissions=frozenset({}),
        conditional={},
    ),
    "SUPPORT": Bundle(
        description="Customer support",
        permissions=frozenset({"admin.users.read", "usage.read", "breakglass.request"}),
        conditional={"case.read": "breakGlass", "document.read": "breakGlass"},
    ),
    "ADMIN": Bundle(
        description="Runs the platform (accounts, flags, rule packs)",
        permissions=frozenset({"admin.users.read", "admin.users.roles", "admin.flags.write", "admin.system.versions", "usage.read", "audit.read.all", "breakglass.approve"}),
        conditional={"admin.rulepacks.publish": "secondApprover"},
    ),
    "ANALYST": Bundle(
        description="Reads usage numbers",
        permissions=frozenset({"usage.read"}),
        conditional={},
    ),
}

ROLE_NAMES: Final[frozenset[str]] = frozenset(ROLES)

RELATIONSHIPS: Final[dict[str, Bundle]] = {
    "owner": Bundle(
        description="The caller is the subject whose data it is and acts without a delegate",
        permissions=frozenset({"case.read", "case.write", "case.personal.reveal", "case.manage", "document.read", "document.upload", "filing.prepare", "filing.approve", "filing.submit", "account.delete", "account.export", "account.manage", "grant.create", "grant.revoke", "grant.read.own", "grant.accept", "grant.use", "audit.read.own"}),
        conditional={},
    ),
    "delegate": Bundle(
        description="The caller acts for the subject under a grant, within its scopes and tax years",
        permissions=frozenset({}),
        conditional={"grant.revoke": "ownGrant", "grant.use": "ownGrant"},
    ),
}

DELEGATE_SCOPES: Final[dict[str, str]] = {
    "case:read": "case.read",
    "case:write": "case.write",
    "documents:read": "document.read",
    "documents:write": "document.upload",
    "filing:prepare": "filing.prepare",
}

SERVICE_SETS: Final[dict[str, ServiceSet]] = {
    "filing-service": ServiceSet(
        client_id="taxfiller-filing-service",
        registered=False,
        permissions=frozenset({"case.read"}),
    ),
    "submission-service": ServiceSet(
        client_id="taxfiller-submission-service",
        registered=False,
        permissions=frozenset({"case.read", "case.personal.reveal", "filing.submit"}),
    ),
    "document-service": ServiceSet(
        client_id="taxfiller-document-service",
        registered=False,
        permissions=frozenset({"document.read"}),
    ),
    "audit-service": ServiceSet(
        client_id="taxfiller-audit-service",
        registered=False,
        permissions=frozenset({"audit.read.all"}),
    ),
}

# OAuth clients (azp) through which staff permissions may be used.
STAFF_CLIENTS: Final[frozenset[str]] = frozenset({"taxfiller-admin"})

DENY_REASONS: Final[dict[str, str]] = {
    "not_found": "The record does not exist or the caller may not know it exists (answered as 404)",
    "permission_missing": "No bundle of the caller holds the permission",
    "owner_in_person_required": "The permission is in-person and the caller is a delegate or staff",
    "second_factor_required": "The session has no second factor and the action needs one",
    "grant_expired": "The grant the delegate acts under has ended or was revoked",
    "grant_year_mismatch": "The grant does not cover the tax year of the record",
    "staff_role_required": "The action needs a staff role the caller does not hold",
    "staff_client_required": "Staff permissions are used only through the admin client (azp), not another app",
    "break_glass_required": "Support reads user data only in a break-glass session for its owner",
    "case_locked": "The case is being filed or was filed and its data no longer changes",
}
