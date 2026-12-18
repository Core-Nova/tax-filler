package bg.taxfiller.security.authz

/**
 * Declares what an endpoint needs: every permission in [value] (catalogue keys such as `case.write`) on one record.
 * Plain Kotlin so it can sit on any handler; libs/web enforces it for Spring MVC controllers.
 *
 * The record is found by [resource]:
 * - [ResourceTypes.PLATFORM] (default): a platform record with no owner (flags, usage, accounts in the admin API):
 *   only staff roles and service sets can hold the permission.
 * - [ResourceTypes.ACTIVE_FIRM]: the caller's active firm (`ws`), for firm-wide calls such as the member list.
 * - [ResourceTypes.SELF]: the caller's own data (`owner` = token `sub`), for `/users/me/...` and for endpoints that
 *   compute on data the caller sends; [yearParam] names the path variable with the tax year, if any.
 * - any other type: loaded by the service's [ResourceOwnerLoader] from the path variable named [idParam].
 *
 * A record that does not exist, or that the caller has no relationship to, is answered 404; any other refusal 403
 * with the deny reason as `code`.
 */
@Target(AnnotationTarget.FUNCTION)
@Retention(AnnotationRetention.RUNTIME)
@MustBeDocumented
annotation class Requires(
    vararg val value: String,
    val resource: String = ResourceTypes.PLATFORM,
    val idParam: String = "id",
    val yearParam: String = "",
)

/**
 * Marks an endpoint that needs no permission because it touches no stored user data (a public estimate, a rule
 * pack's question list). [reason] says why; the authorization matrix reads it.
 */
@Target(AnnotationTarget.FUNCTION)
@Retention(AnnotationRetention.RUNTIME)
@MustBeDocumented
annotation class NoPermission(
    val reason: String,
)

/**
 * Marks an endpoint whose permission check runs in its service, through `PermissionGuard`, instead of before the
 * handler: the record comes from another service (submission reads the case from filing-service) or a list is
 * filtered record by record. [value] are the catalogue keys decided there; [reason] says why it cannot be a
 * [Requires]. Nothing enforces it at runtime: the authorization matrix (`pnpm contracts:check`) compares it with the
 * contract's `x-permission`, and the service's own tests prove the check.
 */
@Target(AnnotationTarget.FUNCTION)
@Retention(AnnotationRetention.RUNTIME)
@MustBeDocumented
annotation class DecidedInService(
    vararg val value: String,
    val reason: String,
)

/** Marks the controller parameter that receives the record a [Requires] check loaded (the loader's `record`). */
@Target(AnnotationTarget.VALUE_PARAMETER)
@Retention(AnnotationRetention.RUNTIME)
@MustBeDocumented
annotation class AuthorizedRecord

/** The resource types [Requires] knows without a loader. */
object ResourceTypes {
    /** A platform record with no owner. */
    const val PLATFORM = "platform"

    /** The caller's own account data. */
    const val SELF = "self"

    /** The [Resource.type] a [SELF] check uses. */
    const val ACCOUNT = "account"

    /**
     * The caller's active firm (token `ws`, AX04), for firm-wide calls that name no record (the member list, the
     * firm's settings): decided as a [FIRM] record of that firm. A caller without an active firm gets 404.
     */
    const val ACTIVE_FIRM = "active-firm"

    /** The [Resource.type] an [ACTIVE_FIRM] check uses (catalogue resource `firm`). */
    const val FIRM = "firm"
}

/**
 * A record a [ResourceOwnerLoader] found: the [resource] the decision reads (owner, tax year, locked) and, optionally,
 * the loaded domain object as [record], handed to the controller through [AuthorizedRecord] so it is read once.
 */
data class OwnedResource(
    val resource: Resource,
    val record: Any? = null,
)

/**
 * Implemented by a service for its own records: resource type + the id from the path → who owns it. Null when there
 * is no such record (answered as not found, exactly like a record the caller may not know about).
 */
interface ResourceOwnerLoader {
    fun load(
        type: String,
        id: String,
    ): OwnedResource?

    /** The `code` of the 404 for this type; services keep their existing codes (`case_not_found`). */
    fun notFoundCode(type: String): String = DenyReason.NOT_FOUND.code

    /**
     * The firm a refused lookup of a missing record was made in, for its decision record (`firmId`), or null outside a
     * firm. A firm service looks records up in the caller's active firm only, so it answers that firm (AF04: every audit
     * entry of a firm service names the firm as well as the member).
     */
    fun firmOfMissing(subject: Subject): String? = null
}
