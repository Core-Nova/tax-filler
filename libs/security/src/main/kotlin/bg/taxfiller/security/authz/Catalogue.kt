// GENERATED from contracts/permissions/catalogue.yaml by scripts/authz-gen.mjs. Do not edit:
// change the catalogue and run `pnpm authz:gen`.
package bg.taxfiller.security.authz

/**
 * Who a permission is for: people acting on their own or a client's data, platform staff, members of a firm (on the
 * firm's records), a client's portal contacts or accountants in a workspace (AC04).
 */
enum class Audience {
    USER,
    STAFF,
    FIRM,
    PORTAL,
    WORKSPACE,
}

/** Every permission of the catalogue. [inPerson]: only the owner in person (services are exempt). */
enum class Permission(
    val key: String,
    val audience: Audience,
    val inPerson: Boolean,
) {
    /** Read a tax case, its answers and its computed result */
    CASE_READ("case.read", Audience.USER, false),

    /** Change the answers and data of a tax case */
    CASE_WRITE("case.write", Audience.USER, false),

    /** See personal identifiers in full (EGN, IBAN) instead of masked */
    CASE_PERSONAL_REVEAL("case.personal.reveal", Audience.USER, true),

    /** Open a new tax case or abandon one */
    CASE_MANAGE("case.manage", Audience.USER, true),

    /** Open a new tax case for a taxpayer in an open country and year */
    CASE_CREATE("case.create", Audience.USER, false),

    /** Read uploaded documents, their pages and scan results */
    DOCUMENT_READ("document.read", Audience.USER, false),

    /** Upload, replace or delete a document in a case */
    DOCUMENT_UPLOAD("document.upload", Audience.USER, false),

    /** Prepare a return from a case (form rows, PDF preview) */
    FILING_PREPARE("filing.prepare", Audience.USER, false),

    /** Approve a prepared return as correct */
    FILING_APPROVE("filing.approve", Audience.USER, true),

    /** Submit an approved return to the tax authority */
    FILING_SUBMIT("filing.submit", Audience.USER, true),

    /** Delete the account and erase its data */
    ACCOUNT_DELETE("account.delete", Audience.USER, true),

    /** Download all data of the account */
    ACCOUNT_EXPORT("account.export", Audience.USER, true),

    /** Read and change own sign-in settings (profile, second factor, sessions) */
    ACCOUNT_MANAGE("account.manage", Audience.USER, true),

    /** Read where an account can be reached (its verified e-mail), to send it a notice */
    ACCOUNT_CONTACT_READ("account.contact.read", Audience.USER, false),

    /** Give an accountant access to own cases */
    GRANT_CREATE("grant.create", Audience.USER, true),

    /** End a grant of access */
    GRANT_REVOKE("grant.revoke", Audience.USER, false),

    /** List the grants and invitations one gave or holds */
    GRANT_READ_OWN("grant.read.own", Audience.USER, false),

    /** Accept an invitation to act for a client (accountant in person) */
    GRANT_ACCEPT("grant.accept", Audience.USER, true),

    /** Act for the client under a grant (exchange for a delegated token) */
    GRANT_USE("grant.use", Audience.USER, false),

    /** Create an accountancy firm and become its partner */
    FIRM_CREATE("firm.create", Audience.USER, true),

    /** Accept an invitation to join a firm or its client portal */
    FIRM_JOIN("firm.join", Audience.USER, true),

    /** Read the audit trail of own data */
    AUDIT_READ_OWN("audit.read.own", Audience.USER, false),

    /** Look up user accounts in the admin panel (no tax data) */
    ADMIN_USERS_READ("admin.users.read", Audience.STAFF, false),

    /** Change the roles of a user account */
    ADMIN_USERS_ROLES("admin.users.roles", Audience.STAFF, false),

    /** Ask for a break-glass session on one user's data (ticket and reason) */
    BREAKGLASS_REQUEST("breakglass.request", Audience.STAFF, false),

    /** Approve or reject another staff member's break-glass request */
    BREAKGLASS_APPROVE("breakglass.approve", Audience.STAFF, false),

    /** Change feature flag overrides */
    ADMIN_FLAGS_WRITE("admin.flags.write", Audience.STAFF, false),

    /** Read the version of every service and any drift (no personal data) */
    ADMIN_SYSTEM_VERSIONS("admin.system.versions", Audience.STAFF, false),

    /** List e-mail templates and preview them with sample values (no user data) */
    ADMIN_TEMPLATES_READ("admin.templates.read", Audience.STAFF, false),

    /** Send a template's sample e-mail to the signed-in admin's own address */
    ADMIN_TEMPLATES_SEND("admin.templates.send", Audience.STAFF, false),

    /** Publish a tax-engine rule pack version */
    ADMIN_RULEPACKS_PUBLISH("admin.rulepacks.publish", Audience.STAFF, false),

    /** Read usage counters (no personal data) */
    USAGE_READ("usage.read", Audience.STAFF, false),

    /** Read, answer and close people's support requests in the admin panel (OP08) */
    SUPPORT_INBOX("support.inbox", Audience.STAFF, false),

    /** Write, edit, publish and unpublish the app's help articles (OP08) */
    HELP_ARTICLES_WRITE("help.articles.write", Audience.STAFF, false),

    /** Read the audit trail of every user */
    AUDIT_READ_ALL("audit.read.all", Audience.STAFF, false),

    /** Read a country's rule pack for a tax year (open packs; drafts for admins) */
    JURISDICTION_PACK_READ("jurisdiction.pack.read", Audience.USER, false),

    /** See the workspace, its clients and its settings */
    WORKSPACE_READ("workspace.read", Audience.WORKSPACE, false),

    /** Change the workspace's name and settings */
    WORKSPACE_MANAGE("workspace.manage", Audience.WORKSPACE, false),

    /** Add a managed taxpayer (a client without an account) to the workspace */
    CLIENT_CREATE("client.create", Audience.WORKSPACE, false),

    /** Archive a client of the workspace or take an archived one back */
    CLIENT_ARCHIVE("client.archive", Audience.WORKSPACE, false),

    /** Invite a client to give the workspace a grant to their own account */
    CLIENT_INVITE("client.invite", Audience.WORKSPACE, false),

    /** See the workspace's client slots for a season and how many are used */
    SLOTS_READ("slots.read", Audience.WORKSPACE, false),

    /** Set how many client slots a workspace has for a season */
    SLOTS_MANAGE("slots.manage", Audience.STAFF, false),

    /** Record that a person's paid plan refund was paid back by hand (reference only) */
    PLANS_REFUNDS("plans.refunds", Audience.STAFF, false),

    /** See the firm's profile, members, teams and absences */
    FIRM_READ("firm.read", Audience.FIRM, false),

    /** Change firm settings, roles, teams, services and templates */
    FIRM_MANAGE("firm.manage", Audience.FIRM, false),

    /** Invite, change and deactivate members and hand over their work */
    FIRM_MEMBERS_MANAGE("firm.members.manage", Audience.FIRM, false),

    /** Read who reached the firm's records (audit trail of the firm) */
    AUDIT_READ_FIRM("audit.read.firm", Audience.FIRM, false),

    /** Read client groups, entities, contacts, facts and engagements */
    CLIENT_READ("client.read", Audience.FIRM, false),

    /** Create and edit client groups, entities, contacts, facts and engagements */
    CLIENT_WRITE("client.write", Audience.FIRM, false),

    /** Change who works on a client and restrict access to it */
    CLIENT_ASSIGN("client.assign", Audience.FIRM, false),

    /** Offboard a client or take a former client back */
    CLIENT_OFFBOARD("client.offboard", Audience.FIRM, false),

    /** See restricted clients without being assigned to them */
    CLIENT_RESTRICTED_READ("client.restricted.read", Audience.FIRM, false),

    /** Open clients' papers with special data (health, offences) */
    CLIENT_SPECIAL_READ("client.special.read", Audience.FIRM, false),

    /** Draft, send and withdraw proposals and engagement letters */
    PROPOSAL_WRITE("proposal.write", Audience.FIRM, false),

    /** Record powers of attorney and KEP certificates with their expiry */
    POA_WRITE("poa.write", Audience.FIRM, false),

    /** Read jobs, tasks, deadlines, document requests, approvals and letters */
    JOB_READ("job.read", Audience.FIRM, false),

    /** Create and work on jobs, tasks, checklists, requests and letters */
    JOB_WRITE("job.write", Audience.FIRM, false),

    /** Approve a job or send it back as its reviewer */
    JOB_REVIEW("job.review", Audience.FIRM, false),

    /** Record a job as filed with the NRA number and date */
    JOB_FILE("job.file", Audience.FIRM, false),

    /** Book, move and cancel meetings and booking slots */
    MEETING_WRITE("meeting.write", Audience.FIRM, false),

    /** Record own time and submit own weekly timesheet */
    TIME_SUBMIT("time.submit", Audience.FIRM, false),

    /** Approve or send back other members' timesheets */
    TIME_APPROVE("time.approve", Audience.FIRM, false),

    /** Read the firm's invoices to clients, payments and extra work */
    INVOICE_READ("invoice.read", Audience.FIRM, false),

    /** Issue invoices, record payments and extra work, send reminders */
    INVOICE_ISSUE("invoice.issue", Audience.FIRM, false),

    /** Issue credit notes and write off amounts */
    INVOICE_CREDIT("invoice.credit", Audience.FIRM, false),

    /** Read AML (ZMIP) files, risk ratings and the training log */
    AML_READ("aml.read", Audience.FIRM, false),

    /** Fill in and submit AML files and record training */
    AML_WRITE("aml.write", Audience.FIRM, false),

    /** Approve a high-risk AML file before work starts */
    AML_APPROVE("aml.approve", Audience.FIRM, false),

    /** Read clients' accounting profiles, VAT months, company tax years and books */
    ACCOUNTING_READ("accounting.read", Audience.FIRM, false),

    /** Edit accounting profiles, VAT ledgers, company tax figures and journal entries */
    ACCOUNTING_WRITE("accounting.write", Audience.FIRM, false),

    /** Approve, close, file and reopen a VAT month, a tax year or the books */
    ACCOUNTING_CLOSE("accounting.close", Audience.FIRM, false),

    /** Read clients' employees, contracts, absences and payroll months */
    ACCOUNTING_PAYROLL_READ("accounting.payroll.read", Audience.FIRM, false),

    /** Edit employees, contracts and absences and compute a payroll month */
    ACCOUNTING_PAYROLL_WRITE("accounting.payroll.write", Audience.FIRM, false),

    /** Approve, close, file and reopen a payroll month */
    ACCOUNTING_PAYROLL_CLOSE("accounting.payroll.close", Audience.FIRM, false),

    /** Read shared mailboxes, threads and client messages */
    MAIL_READ("mail.read", Audience.FIRM, false),

    /** Send e-mail and messages to clients in the firm's name */
    MAIL_SEND("mail.send", Audience.FIRM, false),

    /** Assign, snooze, file and close triage items */
    TRIAGE_MANAGE("triage.manage", Audience.FIRM, false),

    /** Comment on firm records and mention colleagues */
    COMMENT_WRITE("comment.write", Audience.FIRM, false),

    /** Create, change and pause automations */
    AUTOMATION_MANAGE("automation.manage", Audience.FIRM, false),

    /** Read firm reports, workload, the planner and the audit of client access */
    REPORT_READ("report.read", Audience.FIRM, false),

    /** See own requests, documents, approvals, invoices and messages */
    PORTAL_READ("portal.read", Audience.PORTAL, false),

    /** Upload requested documents and tell the firm about changes */
    PORTAL_UPLOAD("portal.upload", Audience.PORTAL, false),

    /** Approve prepared work or ask the firm a question about it */
    PORTAL_APPROVE("portal.approve", Audience.PORTAL, false),

    /** Sign proposals, engagement letters and powers of attorney */
    PORTAL_SIGN("portal.sign", Audience.PORTAL, false),

    /** Pay the firm's invoices online */
    PORTAL_PAY("portal.pay", Audience.PORTAL, false),

    /** Write to the firm and book or move meetings */
    PORTAL_MESSAGE("portal.message", Audience.PORTAL, false),

    /** Invite colleagues of the client to the portal */
    PORTAL_COLLEAGUES("portal.colleagues", Audience.PORTAL, false),
    ;

    companion object {
        private val byKey = entries.associateBy { it.key }

        /** The permission with this catalogue key, or null when the key is unknown. */
        fun fromKey(key: String): Permission? = byKey[key]
    }
}

/** Extra checks a bundle may attach to a permission. */
enum class Condition(
    val key: String,
) {
    /** A second staff member approves before the action takes effect */
    SECOND_APPROVER("secondApprover"),

    /** Only in a recorded break-glass session for the record's owner, read only */
    BREAK_GLASS("breakGlass"),

    /** Only on the grant the caller's delegated token was exchanged under */
    OWN_GRANT("ownGrant"),

    /** A free client slot for the season, or the client already holds one */
    SLOT_AVAILABLE("slotAvailable"),

    /** The acting person has the accountant tier (`tier`, `act.tier` if exchanged) */
    TIER_ACCOUNTANT("tierAccountant"),

    /** The country and year are open (case.create, pack reads; staff exempt) */
    JURISDICTION_OPEN("jurisdictionOpen"),
}

/** User roles are held by people filing; staff roles need a second factor. */
enum class RoleKind {
    USER,
    STAFF,
}

/** The role names of the catalogue; must equal [bg.taxfiller.security.Role]. */
enum class CatalogueRole(
    val kind: RoleKind,
) {
    /** A person filing their own return; data access comes from the owner relationship */
    TAX_USER(RoleKind.USER),

    /** A tax user who may hold grants from clients (the delegate relationship) */
    ACCOUNTANT(RoleKind.USER),

    /** Customer support */
    SUPPORT(RoleKind.STAFF),

    /** Runs the platform (accounts, flags, rule packs) */
    ADMIN(RoleKind.STAFF),

    /** Reads usage numbers */
    ANALYST(RoleKind.STAFF),
}

/** Allowed role names for database checks (identity-service role column). */
object AllowedRoles {
    val NAMES: Set<String> = setOf("TAX_USER", "ACCOUNTANT", "SUPPORT", "ADMIN", "ANALYST")

    /** The check expression the role column uses in migrations. */
    const val SQL_CHECK = "role in ('TAX_USER', 'ACCOUNTANT', 'SUPPORT', 'ADMIN', 'ANALYST')"
}

/** Roles a person holds in the active firm (token `ws_roles`); [key] is the claim value. */
enum class FirmRole(
    val key: String,
) {
    /** Runs the firm; approves high-risk clients, credits and other members' time */
    PARTNER("partner"),

    /** Prepares and reviews clients' work, files it and talks to clients */
    ACCOUNTANT("accountant"),

    /** Collects documents, keeps tasks moving and books meetings */
    ASSISTANT("assistant"),

    /** Answers the shared inboxes and the phone, books meetings */
    RECEPTION("reception"),

    /** Reads clients, work, invoices and reports; changes nothing */
    READ_ONLY("read-only"),
    ;

    companion object {
        private val byKey = entries.associateBy { it.key }

        /** The firm role with this claim value, or null when it is unknown. */
        fun fromKey(key: String): FirmRole? = byKey[key]
    }
}

/** What each firm role grants on the firm's records; tried in catalogue order. */
object FirmRoleBundles {
    /** Runs the firm; approves high-risk clients, credits and other members' time */
    val PARTNER: Bundle =
        Bundle(
            name = "partner",
            permissions =
                setOf(
                    Permission.FIRM_READ,
                    Permission.FIRM_MANAGE,
                    Permission.FIRM_MEMBERS_MANAGE,
                    Permission.AUDIT_READ_FIRM,
                    Permission.CLIENT_READ,
                    Permission.CLIENT_WRITE,
                    Permission.CLIENT_ASSIGN,
                    Permission.CLIENT_OFFBOARD,
                    Permission.CLIENT_RESTRICTED_READ,
                    Permission.CLIENT_SPECIAL_READ,
                    Permission.PROPOSAL_WRITE,
                    Permission.POA_WRITE,
                    Permission.JOB_READ,
                    Permission.JOB_WRITE,
                    Permission.JOB_REVIEW,
                    Permission.JOB_FILE,
                    Permission.MEETING_WRITE,
                    Permission.TIME_SUBMIT,
                    Permission.TIME_APPROVE,
                    Permission.INVOICE_READ,
                    Permission.INVOICE_ISSUE,
                    Permission.INVOICE_CREDIT,
                    Permission.AML_READ,
                    Permission.AML_WRITE,
                    Permission.AML_APPROVE,
                    Permission.ACCOUNTING_READ,
                    Permission.ACCOUNTING_WRITE,
                    Permission.ACCOUNTING_CLOSE,
                    Permission.ACCOUNTING_PAYROLL_READ,
                    Permission.ACCOUNTING_PAYROLL_WRITE,
                    Permission.ACCOUNTING_PAYROLL_CLOSE,
                    Permission.MAIL_READ,
                    Permission.MAIL_SEND,
                    Permission.TRIAGE_MANAGE,
                    Permission.COMMENT_WRITE,
                    Permission.AUTOMATION_MANAGE,
                    Permission.REPORT_READ,
                ),
            conditional = emptyMap(),
        )

    /** Prepares and reviews clients' work, files it and talks to clients */
    val ACCOUNTANT: Bundle =
        Bundle(
            name = "accountant",
            permissions =
                setOf(
                    Permission.FIRM_READ,
                    Permission.CLIENT_READ,
                    Permission.CLIENT_WRITE,
                    Permission.CLIENT_SPECIAL_READ,
                    Permission.PROPOSAL_WRITE,
                    Permission.POA_WRITE,
                    Permission.JOB_READ,
                    Permission.JOB_WRITE,
                    Permission.JOB_REVIEW,
                    Permission.JOB_FILE,
                    Permission.MEETING_WRITE,
                    Permission.TIME_SUBMIT,
                    Permission.INVOICE_READ,
                    Permission.AML_READ,
                    Permission.AML_WRITE,
                    Permission.ACCOUNTING_READ,
                    Permission.ACCOUNTING_WRITE,
                    Permission.ACCOUNTING_CLOSE,
                    Permission.ACCOUNTING_PAYROLL_READ,
                    Permission.ACCOUNTING_PAYROLL_WRITE,
                    Permission.ACCOUNTING_PAYROLL_CLOSE,
                    Permission.MAIL_READ,
                    Permission.MAIL_SEND,
                    Permission.TRIAGE_MANAGE,
                    Permission.COMMENT_WRITE,
                    Permission.REPORT_READ,
                ),
            conditional = emptyMap(),
        )

    /** Collects documents, keeps tasks moving and books meetings */
    val ASSISTANT: Bundle =
        Bundle(
            name = "assistant",
            permissions =
                setOf(
                    Permission.FIRM_READ,
                    Permission.CLIENT_READ,
                    Permission.JOB_READ,
                    Permission.JOB_WRITE,
                    Permission.MEETING_WRITE,
                    Permission.TIME_SUBMIT,
                    Permission.INVOICE_READ,
                    Permission.AML_READ,
                    Permission.AML_WRITE,
                    Permission.ACCOUNTING_READ,
                    Permission.ACCOUNTING_WRITE,
                    Permission.MAIL_READ,
                    Permission.MAIL_SEND,
                    Permission.TRIAGE_MANAGE,
                    Permission.COMMENT_WRITE,
                ),
            conditional = emptyMap(),
        )

    /** Answers the shared inboxes and the phone, books meetings */
    val RECEPTION: Bundle =
        Bundle(
            name = "reception",
            permissions =
                setOf(
                    Permission.FIRM_READ,
                    Permission.CLIENT_READ,
                    Permission.JOB_READ,
                    Permission.MEETING_WRITE,
                    Permission.MAIL_READ,
                    Permission.MAIL_SEND,
                    Permission.TRIAGE_MANAGE,
                    Permission.COMMENT_WRITE,
                ),
            conditional = emptyMap(),
        )

    /** Reads clients, work, invoices and reports; changes nothing */
    val READ_ONLY: Bundle =
        Bundle(
            name = "read-only",
            permissions =
                setOf(
                    Permission.FIRM_READ,
                    Permission.CLIENT_READ,
                    Permission.JOB_READ,
                    Permission.INVOICE_READ,
                    Permission.ACCOUNTING_READ,
                    Permission.REPORT_READ,
                ),
            conditional = emptyMap(),
        )

    val BY_ROLE: Map<FirmRole, Bundle> =
        mapOf(
            FirmRole.PARTNER to PARTNER,
            FirmRole.ACCOUNTANT to ACCOUNTANT,
            FirmRole.ASSISTANT to ASSISTANT,
            FirmRole.RECEPTION to RECEPTION,
            FirmRole.READ_ONLY to READ_ONLY,
        )
}

/** A named set of permissions; [conditional] ones are held only while their [Condition] holds. */
data class Bundle(
    val name: String,
    val permissions: Set<Permission>,
    val conditional: Map<Permission, Condition>,
)

/** What each role grants by itself. */
object RoleBundles {
    /** A person filing their own return; data access comes from the owner relationship */
    val TAX_USER: Bundle =
        Bundle(
            name = "TAX_USER",
            permissions = emptySet(),
            conditional = emptyMap(),
        )

    /** A tax user who may hold grants from clients (the delegate relationship) */
    val ACCOUNTANT: Bundle =
        Bundle(
            name = "ACCOUNTANT",
            permissions = emptySet(),
            conditional = emptyMap(),
        )

    /** Customer support */
    val SUPPORT: Bundle =
        Bundle(
            name = "SUPPORT",
            permissions =
                setOf(
                    Permission.ADMIN_USERS_READ,
                    Permission.USAGE_READ,
                    Permission.BREAKGLASS_REQUEST,
                    Permission.SUPPORT_INBOX,
                ),
            conditional =
                mapOf(
                    Permission.CASE_READ to Condition.BREAK_GLASS,
                    Permission.DOCUMENT_READ to Condition.BREAK_GLASS,
                ),
        )

    /** Runs the platform (accounts, flags, rule packs) */
    val ADMIN: Bundle =
        Bundle(
            name = "ADMIN",
            permissions =
                setOf(
                    Permission.ADMIN_USERS_READ,
                    Permission.ADMIN_USERS_ROLES,
                    Permission.ADMIN_FLAGS_WRITE,
                    Permission.ADMIN_SYSTEM_VERSIONS,
                    Permission.ADMIN_TEMPLATES_READ,
                    Permission.ADMIN_TEMPLATES_SEND,
                    Permission.USAGE_READ,
                    Permission.SUPPORT_INBOX,
                    Permission.HELP_ARTICLES_WRITE,
                    Permission.AUDIT_READ_ALL,
                    Permission.BREAKGLASS_APPROVE,
                    Permission.JURISDICTION_PACK_READ,
                    Permission.SLOTS_READ,
                    Permission.SLOTS_MANAGE,
                    Permission.PLANS_REFUNDS,
                ),
            conditional =
                mapOf(
                    Permission.ADMIN_RULEPACKS_PUBLISH to Condition.SECOND_APPROVER,
                ),
        )

    /** Reads usage numbers */
    val ANALYST: Bundle =
        Bundle(
            name = "ANALYST",
            permissions =
                setOf(
                    Permission.USAGE_READ,
                ),
            conditional = emptyMap(),
        )

    val BY_ROLE: Map<CatalogueRole, Bundle> =
        mapOf(
            CatalogueRole.TAX_USER to TAX_USER,
            CatalogueRole.ACCOUNTANT to ACCOUNTANT,
            CatalogueRole.SUPPORT to SUPPORT,
            CatalogueRole.ADMIN to ADMIN,
            CatalogueRole.ANALYST to ANALYST,
        )
}

/**
 * Bundles that follow from whose data it is (owner), a grant (delegate), firm membership, portal access, custody of a
 * managed taxpayer, one's own workspace or nothing at all (everyone, platform reference data).
 */
object Relationships {
    /** The caller is the subject whose data it is and acts without a delegate */
    val OWNER: Bundle =
        Bundle(
            name = "owner",
            permissions =
                setOf(
                    Permission.CASE_READ,
                    Permission.CASE_WRITE,
                    Permission.CASE_PERSONAL_REVEAL,
                    Permission.CASE_MANAGE,
                    Permission.CASE_CREATE,
                    Permission.DOCUMENT_READ,
                    Permission.DOCUMENT_UPLOAD,
                    Permission.FILING_PREPARE,
                    Permission.FILING_APPROVE,
                    Permission.FILING_SUBMIT,
                    Permission.ACCOUNT_DELETE,
                    Permission.ACCOUNT_EXPORT,
                    Permission.ACCOUNT_MANAGE,
                    Permission.ACCOUNT_CONTACT_READ,
                    Permission.GRANT_CREATE,
                    Permission.GRANT_REVOKE,
                    Permission.GRANT_READ_OWN,
                    Permission.GRANT_ACCEPT,
                    Permission.GRANT_USE,
                    Permission.AUDIT_READ_OWN,
                    Permission.FIRM_CREATE,
                    Permission.FIRM_JOIN,
                    Permission.JURISDICTION_PACK_READ,
                ),
            conditional = emptyMap(),
        )

    /** The caller acts for the subject under a grant, within its scopes and tax years */
    val DELEGATE: Bundle =
        Bundle(
            name = "delegate",
            permissions = emptySet(),
            conditional =
                mapOf(
                    Permission.GRANT_REVOKE to Condition.OWN_GRANT,
                    Permission.GRANT_USE to Condition.OWN_GRANT,
                    Permission.CASE_CREATE to Condition.SLOT_AVAILABLE,
                ),
        )

    /** An active member of the firm that owns the record, with their firm roles */
    val MEMBER: Bundle =
        Bundle(
            name = "member",
            permissions = emptySet(),
            conditional = emptyMap(),
        )

    /** A portal contact of the record's client, with the rights the firm gave them */
    val CONTACT: Bundle =
        Bundle(
            name = "contact",
            permissions =
                setOf(
                    Permission.PORTAL_READ,
                    Permission.PORTAL_UPLOAD,
                    Permission.PORTAL_APPROVE,
                    Permission.PORTAL_SIGN,
                    Permission.PORTAL_PAY,
                    Permission.PORTAL_MESSAGE,
                    Permission.PORTAL_COLLEAGUES,
                ),
            conditional = emptyMap(),
        )

    /** A workspace member acting for a managed taxpayer of the workspace (`ws`) */
    val CUSTODIAN: Bundle =
        Bundle(
            name = "custodian",
            permissions =
                setOf(
                    Permission.CASE_READ,
                    Permission.CASE_WRITE,
                    Permission.DOCUMENT_READ,
                    Permission.DOCUMENT_UPLOAD,
                    Permission.FILING_PREPARE,
                ),
            conditional =
                mapOf(
                    Permission.CASE_CREATE to Condition.SLOT_AVAILABLE,
                    Permission.CLIENT_ARCHIVE to Condition.TIER_ACCOUNTANT,
                    Permission.WORKSPACE_READ to Condition.TIER_ACCOUNTANT,
                    Permission.SLOTS_READ to Condition.TIER_ACCOUNTANT,
                ),
        )

    /** An accountant in person in their own workspace (`ws` without `ws_roles`) */
    val WORKSPACE: Bundle =
        Bundle(
            name = "workspace",
            permissions = emptySet(),
            conditional =
                mapOf(
                    Permission.WORKSPACE_READ to Condition.TIER_ACCOUNTANT,
                    Permission.WORKSPACE_MANAGE to Condition.TIER_ACCOUNTANT,
                    Permission.CLIENT_CREATE to Condition.TIER_ACCOUNTANT,
                    Permission.CLIENT_ARCHIVE to Condition.TIER_ACCOUNTANT,
                    Permission.CLIENT_INVITE to Condition.TIER_ACCOUNTANT,
                    Permission.SLOTS_READ to Condition.TIER_ACCOUNTANT,
                ),
        )

    /** Any signed-in person, for platform reference data (open jurisdiction packs) */
    val EVERYONE: Bundle =
        Bundle(
            name = "everyone",
            permissions =
                setOf(
                    Permission.JURISDICTION_PACK_READ,
                ),
            conditional = emptyMap(),
        )

    /** Grant scope to the permission a delegate gets from it. */
    val DELEGATE_SCOPES: Map<String, Permission> =
        mapOf(
            "case:read" to Permission.CASE_READ,
            "case:create" to Permission.CASE_CREATE,
            "case:write" to Permission.CASE_WRITE,
            "documents:read" to Permission.DOCUMENT_READ,
            "documents:write" to Permission.DOCUMENT_UPLOAD,
            "filing:prepare" to Permission.FILING_PREPARE,
        )
}

/** What a service may do with its own client token. [registered]: identity-service issues it today. */
data class ServiceSet(
    val service: String,
    val clientId: String,
    val registered: Boolean,
    val permissions: Set<Permission>,
)

/** The service sets of the catalogue. */
object ServiceSets {
    val FILING_SERVICE: ServiceSet =
        ServiceSet(
            service = "filing-service",
            clientId = "taxfiller-filing-service",
            registered = false,
            permissions =
                setOf(
                    Permission.CASE_READ,
                ),
        )

    val SUBMISSION_SERVICE: ServiceSet =
        ServiceSet(
            service = "submission-service",
            clientId = "taxfiller-submission-service",
            registered = false,
            permissions =
                setOf(
                    Permission.CASE_READ,
                    Permission.CASE_PERSONAL_REVEAL,
                    Permission.FILING_SUBMIT,
                ),
        )

    val DOCUMENT_SERVICE: ServiceSet =
        ServiceSet(
            service = "document-service",
            clientId = "taxfiller-document-service",
            registered = false,
            permissions =
                setOf(
                    Permission.DOCUMENT_READ,
                ),
        )

    val AUDIT_SERVICE: ServiceSet =
        ServiceSet(
            service = "audit-service",
            clientId = "taxfiller-audit-service",
            registered = false,
            permissions =
                setOf(
                    Permission.AUDIT_READ_ALL,
                ),
        )

    val NOTIFICATION_SERVICE: ServiceSet =
        ServiceSet(
            service = "notification-service",
            clientId = "taxfiller-notification-service",
            registered = true,
            permissions =
                setOf(
                    Permission.ACCOUNT_CONTACT_READ,
                ),
        )

    val ALL: List<ServiceSet> = listOf(FILING_SERVICE, SUBMISSION_SERVICE, DOCUMENT_SERVICE, AUDIT_SERVICE, NOTIFICATION_SERVICE)
}

/** OAuth clients (`azp`) through which staff permissions may be used. */
object StaffClients {
    val ALL: Set<String> = setOf("taxfiller-admin")
}

/**
 * Why a request was refused: for audit and logs, never shown to the client. [workflow]: returned by a record's state
 * machine guard, never by the decision function.
 */
enum class DenyReason(
    val code: String,
    val workflow: Boolean,
) {
    /** The record does not exist or the caller may not know it exists (answered as 404) */
    NOT_FOUND("not_found", false),

    /** No bundle of the caller holds the permission */
    PERMISSION_MISSING("permission_missing", false),

    /** The permission is in-person and the caller is a delegate or staff */
    OWNER_IN_PERSON_REQUIRED("owner_in_person_required", false),

    /** The session has no second factor and the action needs one */
    SECOND_FACTOR_REQUIRED("second_factor_required", false),

    /** The grant the delegate acts under has ended or was revoked */
    GRANT_EXPIRED("grant_expired", false),

    /** The grant does not cover the tax year of the record */
    GRANT_YEAR_MISMATCH("grant_year_mismatch", false),

    /** The action needs a staff role the caller does not hold */
    STAFF_ROLE_REQUIRED("staff_role_required", false),

    /** Staff permissions are used only through the admin client (azp), not another app */
    STAFF_CLIENT_REQUIRED("staff_client_required", false),

    /** Support reads user data only in a break-glass session for its owner */
    BREAK_GLASS_REQUIRED("break_glass_required", false),

    /** The case is being filed or was filed and its data no longer changes */
    CASE_LOCKED("case_locked", false),

    /** The caller's firm membership was deactivated after the token was issued */
    MEMBER_INACTIVE("member_inactive", false),

    /** Only a partner of the firm holds the permission */
    PARTNER_ONLY("partner_only", false),

    /** The reviewer of a job must be someone other than its preparer */
    REVIEWER_MUST_DIFFER("reviewer_must_differ", true),

    /** The caller has no verified accountant profile (checked by identity-service) */
    ACCOUNTANT_NOT_VERIFIED("accountant_not_verified", true),

    /** The grant does not cover the country of the record */
    GRANT_COUNTRY_MISMATCH("grant_country_mismatch", false),

    /** Every client slot of the workspace for the season is in use */
    SLOT_LIMIT_REACHED("slot_limit_reached", false),

    /** The country and year are not open (draft, retired, closed or switched off) */
    JURISDICTION_NOT_OPEN("jurisdiction_not_open", false),

    /** The action needs the accountant tier and the account is personal */
    TIER_REQUIRED("tier_required", false),

    /** The token's workspace is not the workspace in custody of the taxpayer */
    WORKSPACE_MISMATCH("workspace_mismatch", false),

    /** The member holds no valid filing power of attorney for the job's entity */
    FILER_NOT_AUTHORISED("filer_not_authorised", true),
}
