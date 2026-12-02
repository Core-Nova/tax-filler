// GENERATED from contracts/permissions/catalogue.yaml by scripts/authz-gen.mjs. Do not edit:
// change the catalogue and run `pnpm authz:gen`.
package bg.taxfiller.security.authz

/** Who a permission is for: people acting on their own or a client's data, or platform staff. */
enum class Audience {
    USER,
    STAFF,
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

    /** Publish a tax-engine rule pack version */
    ADMIN_RULEPACKS_PUBLISH("admin.rulepacks.publish", Audience.STAFF, false),

    /** Read usage counters (no personal data) */
    USAGE_READ("usage.read", Audience.STAFF, false),

    /** Read the audit trail of every user */
    AUDIT_READ_ALL("audit.read.all", Audience.STAFF, false),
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
                    Permission.USAGE_READ,
                    Permission.AUDIT_READ_ALL,
                    Permission.BREAKGLASS_APPROVE,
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

/** Bundles that follow from whose data it is (owner) or from a grant (delegate). */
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
                    Permission.DOCUMENT_READ,
                    Permission.DOCUMENT_UPLOAD,
                    Permission.FILING_PREPARE,
                    Permission.FILING_APPROVE,
                    Permission.FILING_SUBMIT,
                    Permission.ACCOUNT_DELETE,
                    Permission.ACCOUNT_EXPORT,
                    Permission.ACCOUNT_MANAGE,
                    Permission.GRANT_CREATE,
                    Permission.GRANT_REVOKE,
                    Permission.GRANT_READ_OWN,
                    Permission.GRANT_ACCEPT,
                    Permission.GRANT_USE,
                    Permission.AUDIT_READ_OWN,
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
                ),
        )

    /** Grant scope to the permission a delegate gets from it. */
    val DELEGATE_SCOPES: Map<String, Permission> =
        mapOf(
            "case:read" to Permission.CASE_READ,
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

    val ALL: List<ServiceSet> = listOf(FILING_SERVICE, SUBMISSION_SERVICE, DOCUMENT_SERVICE, AUDIT_SERVICE)
}

/** OAuth clients (`azp`) through which staff permissions may be used. */
object StaffClients {
    val ALL: Set<String> = setOf("taxfiller-admin")
}

/** Why a request was refused: for audit and logs, never shown to the client. */
enum class DenyReason(
    val code: String,
) {
    /** The record does not exist or the caller may not know it exists (answered as 404) */
    NOT_FOUND("not_found"),

    /** No bundle of the caller holds the permission */
    PERMISSION_MISSING("permission_missing"),

    /** The permission is in-person and the caller is a delegate or staff */
    OWNER_IN_PERSON_REQUIRED("owner_in_person_required"),

    /** The session has no second factor and the action needs one */
    SECOND_FACTOR_REQUIRED("second_factor_required"),

    /** The grant the delegate acts under has ended or was revoked */
    GRANT_EXPIRED("grant_expired"),

    /** The grant does not cover the tax year of the record */
    GRANT_YEAR_MISMATCH("grant_year_mismatch"),

    /** The action needs a staff role the caller does not hold */
    STAFF_ROLE_REQUIRED("staff_role_required"),

    /** Staff permissions are used only through the admin client (azp), not another app */
    STAFF_CLIENT_REQUIRED("staff_client_required"),

    /** Support reads user data only in a break-glass session for its owner */
    BREAK_GLASS_REQUIRED("break_glass_required"),

    /** The case is being filed or was filed and its data no longer changes */
    CASE_LOCKED("case_locked"),
}
