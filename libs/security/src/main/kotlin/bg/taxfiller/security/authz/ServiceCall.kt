package bg.taxfiller.security.authz

import bg.taxfiller.security.Principal

/**
 * Marks an endpoint that other services call with their own client-credentials token (P06). The token must be a client
 * token (no person in it), name this service in `aud` and carry [scope]. With [people] a person's token is let through
 * as well, to the endpoint's own rules (tax-engine's deadlines are rule pack data, read by people and by filing-service).
 * libs/web enforces it; a client token on an endpoint without it (and without [Requires]) is refused. Every such
 * endpoint is listed in contracts/service-calls.yaml, which `pnpm contracts:check` compares with the code.
 */
@Target(AnnotationTarget.FUNCTION)
@Retention(AnnotationRetention.RUNTIME)
@MustBeDocumented
annotation class ServiceCall(
    val scope: String,
    val people: Boolean = false,
)

/** Why a service call is refused (the 401/403 `code`). */
enum class ServiceCallRefusal(
    val code: String,
) {
    /** A person's token on an endpoint for services only. */
    SERVICE_TOKEN_REQUIRED("service_token_required"),

    /** A client token whose `aud` does not name this service: fetched for another one. */
    WRONG_AUDIENCE("service_audience_mismatch"),

    /** A client token without the endpoint's scope. */
    SCOPE_MISSING("service_scope_required"),

    /** A client token on an endpoint that declares no service call (nor a catalogue permission). */
    NOT_A_SERVICE_ROUTE("service_route_required"),
}

/** The one rule for a service call, Spring-free so identity-service (Spring Security) and libs/web share it. */
object ServiceCalls {
    /**
     * Null when [caller] may use an endpoint marked [call] (null: not marked) of the service whose own audience is
     * [ownAudience]; [hasRequires] says the endpoint declares a catalogue permission (the decision function then decides
     * about a client token, through the catalogue's `serviceSets`).
     */
    fun refusal(
        caller: Principal,
        call: ServiceCall?,
        ownAudience: String,
        hasRequires: Boolean = false,
    ): ServiceCallRefusal? {
        if (!caller.isClientToken) {
            return if (call != null && !call.people) ServiceCallRefusal.SERVICE_TOKEN_REQUIRED else null
        }
        if (call == null) return if (hasRequires) null else ServiceCallRefusal.NOT_A_SERVICE_ROUTE
        return when {
            ownAudience !in caller.audience -> ServiceCallRefusal.WRONG_AUDIENCE
            call.scope !in caller.scopes -> ServiceCallRefusal.SCOPE_MISSING
            else -> null
        }
    }
}
