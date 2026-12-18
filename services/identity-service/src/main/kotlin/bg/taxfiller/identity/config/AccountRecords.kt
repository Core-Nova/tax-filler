package bg.taxfiller.identity.config

import bg.taxfiller.security.authz.OwnedResource
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.security.authz.Subject
import java.util.UUID

/**
 * Accounts for `@Requires(resource = "account")` on the staff routes that act on one person's account (O02): the record
 * is the account named in the path and its owner is that account, so the decision record names whose data a staff
 * member read or changed and the person sees it under "who saw my data". Nothing is read here: whether the account
 * exists stays the service's answer (`user_not_found`, `erasure_not_found`), as before; a path value that is not an
 * account id is `user_not_found`.
 */
class AccountOwnerLoader : ResourceOwnerLoader {
    override fun load(
        type: String,
        id: String,
    ): OwnedResource? {
        if (type != ResourceTypes.ACCOUNT) return null
        val account = runCatching { UUID.fromString(id) }.getOrNull()?.toString() ?: return null
        return OwnedResource(Resource(ResourceTypes.ACCOUNT, account, owner = account))
    }

    override fun notFoundCode(type: String): String = USER_NOT_FOUND

    companion object {
        const val USER_NOT_FOUND = "user_not_found"
    }
}

/** identity-service's one [ResourceOwnerLoader] (the interceptor takes exactly one): each record type to its loader. */
class IdentityRecordLoader(
    private val byType: Map<String, ResourceOwnerLoader>,
) : ResourceOwnerLoader {
    override fun load(
        type: String,
        id: String,
    ): OwnedResource? = byType[type]?.load(type, id)

    override fun notFoundCode(type: String): String = byType[type]?.notFoundCode(type) ?: super.notFoundCode(type)

    override fun firmOfMissing(subject: Subject): String? = null
}
