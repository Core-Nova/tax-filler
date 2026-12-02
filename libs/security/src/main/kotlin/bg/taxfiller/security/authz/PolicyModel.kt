package bg.taxfiller.security.authz

import java.time.Clock
import java.time.Instant

/** Who asks: a person (possibly acting for someone under a grant) or a service with its own client token. */
sealed interface Subject {
    /**
     * A person's token. [sub] is whose data the token is for; [actor] (`act.sub`) is set when someone else acts
     * under [grant]. [amr] says how the session signed in; [azp] is the client the token was issued to (staff
     * permissions need one of [StaffClients.ALL]); [breakGlassTicket] is the support ticket of an open break-glass session and
     * [breakGlassSubject] the user it was opened for (token claim `bg`, PV13).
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
    ) : Subject {
        /** True when the session passed a second factor (identity-service puts `otp` and `mfa` in `amr`). */
        val hasSecondFactor: Boolean get() = amr.any { it in SECOND_FACTOR_METHODS }
    }

    /** A service calling with its own client token; [name] is the key of its set in [ServiceSets]. */
    data class Service(
        val name: String,
    ) : Subject

    companion object {
        /** `amr` values that prove a second factor (RFC 8176). */
        val SECOND_FACTOR_METHODS: Set<String> = setOf("otp", "mfa")
    }
}

/**
 * The delegation a delegated token was exchanged under: its id, scopes, tax years and end. [countries] are the tax
 * jurisdictions it covers (ISO 3166-1 alpha-2, default `BG`); carried for the multi-country design, no rule reads it yet.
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
 */
data class Resource(
    val type: String,
    val id: String,
    val owner: String?,
    val taxYear: Int? = null,
    val locked: Boolean = false,
)

/** What the decision needs from outside: the time and the grants revoked since their tokens were issued. */
data class DecisionContext(
    val clock: Clock,
    val revokedGrantIds: Set<String> = emptySet(),
) {
    val now: Instant get() = clock.instant()
}

/** Why the caller may touch the record at all. [key] is the language-neutral name used in the test vectors. */
enum class RelationshipKind(
    val key: String,
) {
    OWNER("owner"),
    DELEGATE("delegate"),
    STAFF("staff"),
    SERVICE("service"),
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
