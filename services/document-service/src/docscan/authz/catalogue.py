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
    "case.create": Permission(
        key="case.create",
        description="Open a new tax case for a taxpayer in an open country and year",
        audience="user",
        in_person=False,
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
    "account.contact.read": Permission(
        key="account.contact.read",
        description="Read where an account can be reached (its verified e-mail), to send it a notice",
        audience="user",
        in_person=False,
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
    "firm.create": Permission(
        key="firm.create",
        description="Create an accountancy firm and become its partner",
        audience="user",
        in_person=True,
    ),
    "firm.join": Permission(
        key="firm.join",
        description="Accept an invitation to join a firm or its client portal",
        audience="user",
        in_person=True,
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
    "admin.templates.read": Permission(
        key="admin.templates.read",
        description="List e-mail templates and preview them with sample values (no user data)",
        audience="staff",
        in_person=False,
    ),
    "admin.templates.send": Permission(
        key="admin.templates.send",
        description="Send a template's sample e-mail to the signed-in admin's own address",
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
    "support.inbox": Permission(
        key="support.inbox",
        description="Read, answer and close people's support requests in the admin panel (OP08)",
        audience="staff",
        in_person=False,
    ),
    "help.articles.write": Permission(
        key="help.articles.write",
        description="Write, edit, publish and unpublish the app's help articles (OP08)",
        audience="staff",
        in_person=False,
    ),
    "audit.read.all": Permission(
        key="audit.read.all",
        description="Read the audit trail of every user",
        audience="staff",
        in_person=False,
    ),
    "jurisdiction.pack.read": Permission(
        key="jurisdiction.pack.read",
        description="Read a country's rule pack for a tax year (open packs; drafts for admins)",
        audience="user",
        in_person=False,
    ),
    "workspace.read": Permission(
        key="workspace.read",
        description="See the workspace, its clients and its settings",
        audience="workspace",
        in_person=False,
    ),
    "workspace.manage": Permission(
        key="workspace.manage",
        description="Change the workspace's name and settings",
        audience="workspace",
        in_person=False,
    ),
    "client.create": Permission(
        key="client.create",
        description="Add a managed taxpayer (a client without an account) to the workspace",
        audience="workspace",
        in_person=False,
    ),
    "client.archive": Permission(
        key="client.archive",
        description="Archive a client of the workspace or take an archived one back",
        audience="workspace",
        in_person=False,
    ),
    "client.invite": Permission(
        key="client.invite",
        description="Invite a client to give the workspace a grant to their own account",
        audience="workspace",
        in_person=False,
    ),
    "slots.read": Permission(
        key="slots.read",
        description="See the workspace's client slots for a season and how many are used",
        audience="workspace",
        in_person=False,
    ),
    "slots.manage": Permission(
        key="slots.manage",
        description="Set how many client slots a workspace has for a season",
        audience="staff",
        in_person=False,
    ),
    "firm.read": Permission(
        key="firm.read",
        description="See the firm's profile, members, teams and absences",
        audience="firm",
        in_person=False,
    ),
    "firm.manage": Permission(
        key="firm.manage",
        description="Change firm settings, roles, teams, services and templates",
        audience="firm",
        in_person=False,
    ),
    "firm.members.manage": Permission(
        key="firm.members.manage",
        description="Invite, change and deactivate members and hand over their work",
        audience="firm",
        in_person=False,
    ),
    "audit.read.firm": Permission(
        key="audit.read.firm",
        description="Read who reached the firm's records (audit trail of the firm)",
        audience="firm",
        in_person=False,
    ),
    "client.read": Permission(
        key="client.read",
        description="Read client groups, entities, contacts, facts and engagements",
        audience="firm",
        in_person=False,
    ),
    "client.write": Permission(
        key="client.write",
        description="Create and edit client groups, entities, contacts, facts and engagements",
        audience="firm",
        in_person=False,
    ),
    "client.assign": Permission(
        key="client.assign",
        description="Change who works on a client and restrict access to it",
        audience="firm",
        in_person=False,
    ),
    "client.offboard": Permission(
        key="client.offboard",
        description="Offboard a client or take a former client back",
        audience="firm",
        in_person=False,
    ),
    "client.restricted.read": Permission(
        key="client.restricted.read",
        description="See restricted clients without being assigned to them",
        audience="firm",
        in_person=False,
    ),
    "proposal.write": Permission(
        key="proposal.write",
        description="Draft, send and withdraw proposals and engagement letters",
        audience="firm",
        in_person=False,
    ),
    "poa.write": Permission(
        key="poa.write",
        description="Record powers of attorney and KEP certificates with their expiry",
        audience="firm",
        in_person=False,
    ),
    "job.read": Permission(
        key="job.read",
        description="Read jobs, tasks, deadlines, document requests, approvals and letters",
        audience="firm",
        in_person=False,
    ),
    "job.write": Permission(
        key="job.write",
        description="Create and work on jobs, tasks, checklists, requests and letters",
        audience="firm",
        in_person=False,
    ),
    "job.review": Permission(
        key="job.review",
        description="Approve a job or send it back as its reviewer",
        audience="firm",
        in_person=False,
    ),
    "job.file": Permission(
        key="job.file",
        description="Record a job as filed with the NRA number and date",
        audience="firm",
        in_person=False,
    ),
    "meeting.write": Permission(
        key="meeting.write",
        description="Book, move and cancel meetings and booking slots",
        audience="firm",
        in_person=False,
    ),
    "time.submit": Permission(
        key="time.submit",
        description="Record own time and submit own weekly timesheet",
        audience="firm",
        in_person=False,
    ),
    "time.approve": Permission(
        key="time.approve",
        description="Approve or send back other members' timesheets",
        audience="firm",
        in_person=False,
    ),
    "invoice.read": Permission(
        key="invoice.read",
        description="Read the firm's invoices to clients, payments and extra work",
        audience="firm",
        in_person=False,
    ),
    "invoice.issue": Permission(
        key="invoice.issue",
        description="Issue invoices, record payments and extra work, send reminders",
        audience="firm",
        in_person=False,
    ),
    "invoice.credit": Permission(
        key="invoice.credit",
        description="Issue credit notes and write off amounts",
        audience="firm",
        in_person=False,
    ),
    "aml.read": Permission(
        key="aml.read",
        description="Read AML (ZMIP) files, risk ratings and the training log",
        audience="firm",
        in_person=False,
    ),
    "aml.write": Permission(
        key="aml.write",
        description="Fill in and submit AML files and record training",
        audience="firm",
        in_person=False,
    ),
    "aml.approve": Permission(
        key="aml.approve",
        description="Approve a high-risk AML file before work starts",
        audience="firm",
        in_person=False,
    ),
    "mail.read": Permission(
        key="mail.read",
        description="Read shared mailboxes, threads and client messages",
        audience="firm",
        in_person=False,
    ),
    "mail.send": Permission(
        key="mail.send",
        description="Send e-mail and messages to clients in the firm's name",
        audience="firm",
        in_person=False,
    ),
    "triage.manage": Permission(
        key="triage.manage",
        description="Assign, snooze, file and close triage items",
        audience="firm",
        in_person=False,
    ),
    "comment.write": Permission(
        key="comment.write",
        description="Comment on firm records and mention colleagues",
        audience="firm",
        in_person=False,
    ),
    "automation.manage": Permission(
        key="automation.manage",
        description="Create, change and pause automations",
        audience="firm",
        in_person=False,
    ),
    "report.read": Permission(
        key="report.read",
        description="Read firm reports, workload, the planner and the audit of client access",
        audience="firm",
        in_person=False,
    ),
    "portal.read": Permission(
        key="portal.read",
        description="See own requests, documents, approvals, invoices and messages",
        audience="portal",
        in_person=False,
    ),
    "portal.upload": Permission(
        key="portal.upload",
        description="Upload requested documents and tell the firm about changes",
        audience="portal",
        in_person=False,
    ),
    "portal.approve": Permission(
        key="portal.approve",
        description="Approve prepared work or ask the firm a question about it",
        audience="portal",
        in_person=False,
    ),
    "portal.sign": Permission(
        key="portal.sign",
        description="Sign proposals, engagement letters and powers of attorney",
        audience="portal",
        in_person=False,
    ),
    "portal.pay": Permission(
        key="portal.pay",
        description="Pay the firm's invoices online",
        audience="portal",
        in_person=False,
    ),
    "portal.message": Permission(
        key="portal.message",
        description="Write to the firm and book or move meetings",
        audience="portal",
        in_person=False,
    ),
    "portal.colleagues": Permission(
        key="portal.colleagues",
        description="Invite colleagues of the client to the portal",
        audience="portal",
        in_person=False,
    ),
}

CONDITIONS: Final[dict[str, str]] = {
    "secondApprover": "A second staff member approves before the action takes effect",
    "breakGlass": "Only in a recorded break-glass session for the record's owner, read only",
    "ownGrant": "Only on the grant the caller's delegated token was exchanged under",
    "slotAvailable": "A free client slot for the season, or the client already holds one",
    "tierAccountant": "The acting person has the accountant tier (`tier`, `act.tier` if exchanged)",
    "jurisdictionOpen": "The country and year are open (case.create, pack reads; staff exempt)",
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
        permissions=frozenset(
            {"admin.users.read", "usage.read", "breakglass.request", "support.inbox"}
        ),
        conditional={"case.read": "breakGlass", "document.read": "breakGlass"},
    ),
    "ADMIN": Bundle(
        description="Runs the platform (accounts, flags, rule packs)",
        permissions=frozenset(
            {
                "admin.users.read",
                "admin.users.roles",
                "admin.flags.write",
                "admin.system.versions",
                "admin.templates.read",
                "admin.templates.send",
                "usage.read",
                "support.inbox",
                "help.articles.write",
                "audit.read.all",
                "breakglass.approve",
                "jurisdiction.pack.read",
                "slots.read",
                "slots.manage",
            }
        ),
        conditional={"admin.rulepacks.publish": "secondApprover"},
    ),
    "ANALYST": Bundle(
        description="Reads usage numbers",
        permissions=frozenset({"usage.read"}),
        conditional={},
    ),
}

ROLE_NAMES: Final[frozenset[str]] = frozenset(ROLES)

# Firm roles (token ws_roles) and their bundles, in the order a member's roles are tried.
FIRM_ROLES: Final[dict[str, Bundle]] = {
    "partner": Bundle(
        description="Runs the firm; approves high-risk clients, credits and other members' time",
        permissions=frozenset(
            {
                "firm.read",
                "firm.manage",
                "firm.members.manage",
                "audit.read.firm",
                "client.read",
                "client.write",
                "client.assign",
                "client.offboard",
                "client.restricted.read",
                "proposal.write",
                "poa.write",
                "job.read",
                "job.write",
                "job.review",
                "job.file",
                "meeting.write",
                "time.submit",
                "time.approve",
                "invoice.read",
                "invoice.issue",
                "invoice.credit",
                "aml.read",
                "aml.write",
                "aml.approve",
                "mail.read",
                "mail.send",
                "triage.manage",
                "comment.write",
                "automation.manage",
                "report.read",
            }
        ),
        conditional={},
    ),
    "accountant": Bundle(
        description="Prepares and reviews clients' work, files it and talks to clients",
        permissions=frozenset(
            {
                "firm.read",
                "client.read",
                "client.write",
                "proposal.write",
                "poa.write",
                "job.read",
                "job.write",
                "job.review",
                "job.file",
                "meeting.write",
                "time.submit",
                "invoice.read",
                "aml.read",
                "aml.write",
                "mail.read",
                "mail.send",
                "triage.manage",
                "comment.write",
                "report.read",
            }
        ),
        conditional={},
    ),
    "assistant": Bundle(
        description="Collects documents, keeps tasks moving and books meetings",
        permissions=frozenset(
            {
                "firm.read",
                "client.read",
                "job.read",
                "job.write",
                "meeting.write",
                "time.submit",
                "invoice.read",
                "aml.read",
                "aml.write",
                "mail.read",
                "mail.send",
                "triage.manage",
                "comment.write",
            }
        ),
        conditional={},
    ),
    "reception": Bundle(
        description="Answers the shared inboxes and the phone, books meetings",
        permissions=frozenset(
            {
                "firm.read",
                "client.read",
                "job.read",
                "meeting.write",
                "mail.read",
                "mail.send",
                "triage.manage",
                "comment.write",
            }
        ),
        conditional={},
    ),
    "read-only": Bundle(
        description="Reads clients, work, invoices and reports; changes nothing",
        permissions=frozenset(
            {"firm.read", "client.read", "job.read", "invoice.read", "report.read"}
        ),
        conditional={},
    ),
}

RELATIONSHIPS: Final[dict[str, Bundle]] = {
    "owner": Bundle(
        description="The caller is the subject whose data it is and acts without a delegate",
        permissions=frozenset(
            {
                "case.read",
                "case.write",
                "case.personal.reveal",
                "case.manage",
                "case.create",
                "document.read",
                "document.upload",
                "filing.prepare",
                "filing.approve",
                "filing.submit",
                "account.delete",
                "account.export",
                "account.manage",
                "account.contact.read",
                "grant.create",
                "grant.revoke",
                "grant.read.own",
                "grant.accept",
                "grant.use",
                "audit.read.own",
                "firm.create",
                "firm.join",
                "jurisdiction.pack.read",
            }
        ),
        conditional={},
    ),
    "delegate": Bundle(
        description="The caller acts for the subject under a grant, within its scopes and tax years",
        permissions=frozenset({}),
        conditional={
            "grant.revoke": "ownGrant",
            "grant.use": "ownGrant",
            "case.create": "slotAvailable",
        },
    ),
    "member": Bundle(
        description="An active member of the firm that owns the record, with their firm roles",
        permissions=frozenset({}),
        conditional={},
    ),
    "contact": Bundle(
        description="A portal contact of the record's client, with the rights the firm gave them",
        permissions=frozenset(
            {
                "portal.read",
                "portal.upload",
                "portal.approve",
                "portal.sign",
                "portal.pay",
                "portal.message",
                "portal.colleagues",
            }
        ),
        conditional={},
    ),
    "custodian": Bundle(
        description="A workspace member acting for a managed taxpayer of the workspace (`ws`)",
        permissions=frozenset(
            {"case.read", "case.write", "document.read", "document.upload", "filing.prepare"}
        ),
        conditional={
            "case.create": "slotAvailable",
            "client.archive": "tierAccountant",
            "workspace.read": "tierAccountant",
            "slots.read": "tierAccountant",
        },
    ),
    "workspace": Bundle(
        description="An accountant in person in their own workspace (`ws` without `ws_roles`)",
        permissions=frozenset({}),
        conditional={
            "workspace.read": "tierAccountant",
            "workspace.manage": "tierAccountant",
            "client.create": "tierAccountant",
            "client.archive": "tierAccountant",
            "client.invite": "tierAccountant",
            "slots.read": "tierAccountant",
        },
    ),
    "everyone": Bundle(
        description="Any signed-in person, for platform reference data (open jurisdiction packs)",
        permissions=frozenset({"jurisdiction.pack.read"}),
        conditional={},
    ),
}

DELEGATE_SCOPES: Final[dict[str, str]] = {
    "case:read": "case.read",
    "case:create": "case.create",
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
    "notification-service": ServiceSet(
        client_id="taxfiller-notification-service",
        registered=True,
        permissions=frozenset({"account.contact.read"}),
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
    "member_inactive": "The caller's firm membership was deactivated after the token was issued",
    "partner_only": "Only a partner of the firm holds the permission",
    "reviewer_must_differ": "The reviewer of a job must be someone other than its preparer",
    "accountant_not_verified": "The caller has no verified accountant profile (checked by identity-service)",
    "grant_country_mismatch": "The grant does not cover the country of the record",
    "slot_limit_reached": "Every client slot of the workspace for the season is in use",
    "jurisdiction_not_open": "The country and year are not open (draft, retired, closed or switched off)",
    "tier_required": "The action needs the accountant tier and the account is personal",
    "workspace_mismatch": "The token's workspace is not the workspace in custody of the taxpayer",
}

# Deny reasons returned by a record's state machine guard, never by the decision function.
WORKFLOW_DENY_REASONS: Final[frozenset[str]] = frozenset(
    {"reviewer_must_differ", "accountant_not_verified"}
)
