package bg.taxfiller.security

import bg.taxfiller.security.authz.CatalogueRole
import bg.taxfiller.security.authz.RoleKind
import java.time.Instant

/**
 * Roles a user can hold: the roles of the permission catalogue (contracts/permissions/catalogue.yaml),
 * generated as [CatalogueRole]. A user may hold several: an accountant is also a tax user.
 * Staff roles (kind STAFF: SUPPORT, ADMIN, ANALYST) need a second factor in identity-service.
 */
typealias Role = CatalogueRole

/** Lookups over [Role] taken from the catalogue, so no service keeps its own role list. */
object Roles {
    private val byName: Map<String, Role> = Role.entries.associateBy { it.name }

    /** The staff roles of the catalogue. */
    val STAFF: Set<Role> = Role.entries.filter { it.kind == RoleKind.STAFF }.toSet()

    /** The role with this exact name, or null when the catalogue has none. */
    fun fromName(name: String): Role? = byName[name]

    fun isStaff(role: Role): Boolean = role in STAFF

    fun hasStaffRole(roles: Collection<Role>): Boolean = roles.any { it in STAFF }
}

/**
 * Who is calling. The rule every service follows:
 * authorize against [subject] (whose data it is), audit against [actor] (who is acting).
 *
 * For an ordinary call [actor] is null and the caller is the subject. When an accountant works in a
 * client's case, the token carries the client as subject and the accountant as actor, with the
 * scopes and tax years the client granted.
 *
 * [amr] is how the session signed in (`pwd`, `otp`, `mfa`); a token without it counts as no second factor.
 * [azp] is the client the token was issued to. [grantExpiresAt] is the end of the grant a delegated token was
 * exchanged under (claim `grant_exp`, issued by identity-service's token exchange since PV10); a token without it is
 * treated as an open grant (the token's own 5-minute life still limits it). [countries] is the grant's `countries`
 * claim (empty when the token has none). [ws] is the active firm (claim `ws`) and [wsRoles] the roles held in it
 * (claim `ws_roles`), both set by identity-service for firm members (AX04). [tier] is the acting person's account tier
 * (claim `tier`; on an exchanged token `act.tier`, AC02); null when the token has none, which reads as personal.
 *
 * Access decisions are not made here: turn the principal into a decision subject (`authz.Subjects.of`) and ask the
 * shared `PolicyDecider` (PV06 removed the old `mayAct` and `isOwnerInPerson`).
 */
data class Principal(
    val subject: String,
    val actor: String?,
    val roles: Set<Role>,
    val scopes: Set<String>,
    val taxYears: Set<Int>,
    val sessionId: String?,
    val delegationId: String?,
    val amr: Set<String> = emptySet(),
    val azp: String? = null,
    val grantExpiresAt: Instant? = null,
    val countries: Set<String> = emptySet(),
    val breakGlass: BreakGlassClaim? = null,
    val ws: String? = null,
    val wsRoles: Set<String> = emptySet(),
    val tier: String? = null,
    /** The token's `aud` (P06): `taxfiller-api` for people, the one target service for a client-credentials token. */
    val audience: Set<String> = emptySet(),
) {
    /** The person to record in the audit trail. */
    val auditActor: String get() = actor ?: subject

    val isDelegated: Boolean get() = actor != null

    fun hasRole(role: Role): Boolean = role in roles

    /**
     * A client-credentials token (P06): the client is the subject and it carries nothing of a person (no actor, roles,
     * grant, session or workspace).
     */
    val isClientToken: Boolean
        get() =
            azp != null &&
                subject == azp &&
                actor == null &&
                roles.isEmpty() &&
                delegationId == null &&
                sessionId == null &&
                ws == null
}

object Scopes {
    const val CASE_READ = "case:read"
    const val CASE_WRITE = "case:write"
    const val DOCUMENTS_READ = "documents:read"
    const val DOCUMENTS_WRITE = "documents:write"
    const val FILING_PREPARE = "filing:prepare"

    /** Service-to-service only: reading the flag snapshot from admin-service. Never delegated to a user. */
    const val FLAGS_READ = "flags:read"

    /** Service-to-service only: the contact points of one account, read from identity-service by notification-service. */
    const val CONTACT_POINTS_READ = "contact-points:read"

    /** Service-to-service only: a rule pack's deadlines, read from tax-engine by filing-service's reminder job (P06). */
    const val DEADLINES_READ = "deadlines:read"

    /** Service-to-service only: practice-service matches an inbound mail sender's address to a client contact (AF14). */
    const val CONTACTS_MATCH = "contacts:match"

    /** Service-to-service only: conversation-service files an e-mail attachment in document-service's firm files (AF14a). */
    const val FILES_INGEST = "files:ingest"

    /**
     * Service-to-service only: filing-service marks a person's paid plan performed in full in billing-service (V37), which
     * after an early start ends the right of withdrawal (ЗЗП чл. 57, т. 1 `[verify]`).
     */
    const val PLAN_PERFORMANCE_WRITE = "plan-performance:write"

    /**
     * Service-to-service only: practice-service reads a self sign-up from a firm's public page (name, e-mail, news consent)
     * from identity-service (AF56). Events carry ids only; the personal data is pulled with this scope.
     */
    const val SIGNUPS_READ = "signups:read"

    /** Service-to-service only: work-service reads a return's required document list from filing-service (AF58). */
    const val DOCUMENTS_REQUIRED = "documents:required"

    /** Service-to-service only: filing-service reads the document rules of a year's rule pack from tax-engine (AF58). */
    const val DOCUMENTS_RULES = "documents:rules"

    /** Service-to-service only: work-service asks practice-service who may file for an entity before a job is filed (AF33). */
    const val FILERS_READ = "filers:read"

    /**
     * P06: the one service a service scope is for. identity-service sets a client-credentials token's `aud` to the targets of
     * its scopes, so a token fetched for one service is refused by every other one. Same pairs as the `service` calls of
     * contracts/service-calls.yaml (checked by `pnpm contracts:check`).
     */
    val SERVICE_AUDIENCES: Map<String, String> =
        mapOf(
            FLAGS_READ to "admin-service",
            CONTACT_POINTS_READ to "identity-service",
            DEADLINES_READ to "tax-engine",
            CONTACTS_MATCH to "practice-service",
            FILES_INGEST to "document-service",
            PLAN_PERFORMANCE_WRITE to "billing-service",
            SIGNUPS_READ to "identity-service",
            DOCUMENTS_REQUIRED to "filing-service",
            DOCUMENTS_RULES to "tax-engine",
            FILERS_READ to "practice-service",
        )

    val ALL_DELEGABLE = setOf(CASE_READ, CASE_WRITE, DOCUMENTS_READ, DOCUMENTS_WRITE, FILING_PREPARE)

    /**
     * Opening a case for the client (permission `case.create`, AC04). In the catalogue and the decision already, but not
     * yet in [ALL_DELEGABLE]: invitations may name it once slots exist (AC08) and grants carry countries (AC05).
     */
    const val CASE_CREATE = "case:create"
}

/** Claim `bg` of a break-glass token (PV13): the session [id], its support [ticket] and the user ([subject]) it covers. */
data class BreakGlassClaim(
    val id: String,
    val ticket: String,
    val subject: String,
)
