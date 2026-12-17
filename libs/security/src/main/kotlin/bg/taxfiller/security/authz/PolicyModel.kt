package bg.taxfiller.security.authz

import java.time.Clock
import java.time.Instant

/** Who asks: a person (possibly acting for someone under a grant) or a service with its own client token. */
sealed interface Subject {
    /**
     * A person's token. [sub] is whose data the token is for; [actor] (`act.sub`) is set when someone else acts
     * under [grant]. [amr] says how the session signed in; [azp] is the client the token was issued to (staff
     * permissions need one of [StaffClients.ALL]); [breakGlassTicket] is the support ticket of an open break-glass session and
     * [breakGlassSubject] the user it was opened for (token claim `bg`, PV13). [ws] is the active firm (token claim
     * `ws`) and [wsRoles] the roles held in it (`ws_roles`: [FirmRole] keys, or `contact` for a client's portal contact).
     * Without `ws_roles`, [ws] is the person's own workspace (AC03), and on an exchanged token without a grant the
     * workspace in custody of the taxpayer (AC05); a service passes it only after `WorkspaceClaims.verified`.
     * [tier] is the acting person's account tier (claim `tier`, or `act.tier` on an exchanged token; AC02).
     */
    data class Person(
        val sub: String,
        val actor: String? = null,
        val roles: Set<CatalogueRole> = emptySet(),
        val grant: Grant? = null,
        val amr: Set<String> = emptySet(),
        val azp: String? = null,
        val breakGlassTicket: String? = null,
        val breakGlassSubject: String? = null,
        val ws: String? = null,
        val wsRoles: Set<String> = emptySet(),
        val tier: String? = null,
    ) : Subject {
        /** True when the session passed a second factor (identity-service puts `otp` and `mfa` in `amr`). */
        val hasSecondFactor: Boolean get() = amr.any { it in SECOND_FACTOR_METHODS }

        /** True on the accountant tier; a missing or unknown tier reads as personal (AC02). */
        val isAccountantTier: Boolean get() = tier == ACCOUNTANT_TIER
    }

    /** A service calling with its own client token; [name] is the key of its set in [ServiceSets]. */
    data class Service(
        val name: String,
    ) : Subject

    companion object {
        /** `amr` values that prove a second factor (RFC 8176). */
        val SECOND_FACTOR_METHODS: Set<String> = setOf("otp", "mfa")

        /** The `tier` claim value of an accountant-tier account (AC02). */
        const val ACCOUNTANT_TIER: String = "accountant"
    }
}

/**
 * The delegation a delegated token was exchanged under: its id, scopes, tax years and end. [countries] are the tax
 * jurisdictions it covers (ISO 3166-1 alpha-2, default `BG`); a record of another country is `grant_country_mismatch` (AC04).
 */
data class Grant(
    val id: String,
    val scopes: Set<String>,
    val taxYears: Set<Int>,
    val expiresAt: Instant?,
    val countries: Set<String> = DEFAULT_COUNTRIES,
) {
    companion object {
        /** What a grant covers when its token names no country: Bulgaria, the only jurisdiction today. */
        val DEFAULT_COUNTRIES: Set<String> = setOf("BG")
    }
}

/**
 * What is asked about. [owner] is the subject whose data it is (null for platform records such as flags or
 * rule packs); [locked] is true once the case is being filed or filed (PV11; approved cases are not locked). For a grant record [id] is the grant id.
 * [firm] is the firm that owns a firm record (AX01; null for everything else) and [client] the client group it belongs
 * to, if any. AC04: [country] is the record's jurisdiction (ISO 3166-1 alpha-2; null when it has none);
 * [workspace] the workspace that holds it (a managed taxpayer's records: the custodian workspace; the workspace's own
 * records: itself; null for everything else); [jurisdictionOpen] whether its country and year are open (pack registry),
 * read only for `case.create` and `jurisdiction.pack.read`, where missing means closed.
 */
data class Resource(
    val type: String,
    val id: String,
    val owner: String?,
    val taxYear: Int? = null,
    val locked: Boolean = false,
    val firm: String? = null,
    val client: String? = null,
    val country: String? = null,
    val workspace: String? = null,
    val jurisdictionOpen: Boolean = false,
)

/**
 * What the decision needs from outside: the time and the grants revoked since their tokens were issued. For firm
 * records also the service's projections: [inactiveMembers] (subs deactivated since their token was issued,
 * `member.deactivated`), [restrictedClients] (restricted client id to the subs assigned to it, `client.access_changed`)
 * and [portalAccess] (contact sub to client id to the portal permissions the firm gave them). For `case.create` by a
 * custodian or delegate, [slots] are the workspace's client slots for the season (null: unknown, refused).
 */
data class DecisionContext(
    val clock: Clock,
    val revokedGrantIds: Set<String> = emptySet(),
    val inactiveMembers: Set<String> = emptySet(),
    val restrictedClients: Map<String, Set<String>> = emptyMap(),
    val portalAccess: Map<String, Map<String, Set<Permission>>> = emptyMap(),
    val slots: SlotFacts? = null,
) {
    val now: Instant get() = clock.instant()
}

/**
 * A workspace's client slots for one season (AC08 supplies them from a cached counter): [used] of [limit], and [held]
 * when the taxpayer already holds a slot this season (a second case, country or correction takes none).
 */
data class SlotFacts(
    val used: Int,
    val limit: Int,
    val held: Boolean = false,
) {
    val available: Boolean get() = held || used < limit
}

/** Why the caller may touch the record at all. [key] is the language-neutral name used in the test vectors. */
enum class RelationshipKind(
    val key: String,
) {
    OWNER("owner"),
    DELEGATE("delegate"),
    STAFF("staff"),
    SERVICE("service"),
    MEMBER("member"),
    CONTACT("contact"),
    CUSTODIAN("custodian"),
    WORKSPACE("workspace"),
    EVERYONE("everyone"),
    ;

    companion object {
        private val byKey = entries.associateBy { it.key }

        /** The kind with this key, or null when the key is unknown. */
        fun fromKey(key: String): RelationshipKind? = byKey[key]
    }
}

/** The answer of a [PolicyDecider]. */
sealed interface Decision {
    /**
     * Allowed through [relationship], by the bundle named [bundle] (`owner`, `delegate`, a role name or a service
     * name). [needsSecondApprover]: the caller must still run the second-approver workflow before it takes effect.
     */
    data class Allow(
        val relationship: RelationshipKind,
        val bundle: String,
        val needsSecondApprover: Boolean = false,
    ) : Decision

    /** Refused; [reason] is for the audit trail and logs, never for the client. */
    data class Deny(
        val reason: DenyReason,
    ) : Decision
}
