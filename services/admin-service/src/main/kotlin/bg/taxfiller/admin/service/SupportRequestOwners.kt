package bg.taxfiller.admin.service

import bg.taxfiller.admin.repository.SupportRequestReader
import bg.taxfiller.security.authz.OwnedResource
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceOwnerLoader
import java.util.UUID

/** The `resource` of the staff routes on one support request. */
object SupportResources {
    const val SUPPORT_REQUEST = "support-request"
}

/**
 * The one [ResourceOwnerLoader] of the service: a support request belongs to the person who sent it, so a staff
 * decision on it names that account and the person sees it under "who saw my data" (O02). A missing request, or an id
 * that is not a UUID, is 404 `request_not_found`.
 */
class SupportRequestOwners(
    private val requests: SupportRequestReader,
) : ResourceOwnerLoader {
    override fun load(
        type: String,
        id: String,
    ): OwnedResource? {
        if (type != SupportResources.SUPPORT_REQUEST) return null
        val requestId = runCatching { UUID.fromString(id) }.getOrNull() ?: return null
        val found = requests.find(requestId) ?: return null
        return OwnedResource(Resource(SupportResources.SUPPORT_REQUEST, requestId.toString(), owner = found.ownerId))
    }

    override fun notFoundCode(type: String): String = REQUEST_NOT_FOUND
}
