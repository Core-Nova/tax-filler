package bg.taxfiller.billing.service

import bg.taxfiller.security.authz.OwnedResource
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.security.authz.Subject
import java.util.UUID

/** The `resource` of the slot routes: a workspace as the decision function reads it (`Resource.workspace` = itself). */
object SlotResources {
    const val WORKSPACE = "workspace"
}

/**
 * The one [ResourceOwnerLoader] of the service: a `workspace` resource is the workspace named in the path (billing keeps
 * no workspace list, so any well-formed id exists; the decision's relationship decides who may ask: the verified own
 * workspace, or staff, else 404), everything else goes to the record loader of the firm invoicing module.
 */
class WorkspaceResourceLoader(
    private val records: ResourceOwnerLoader,
) : ResourceOwnerLoader {
    override fun load(
        type: String,
        id: String,
    ): OwnedResource? {
        if (type != SlotResources.WORKSPACE) return records.load(type, id)
        val workspace = runCatching { UUID.fromString(id) }.getOrNull() ?: return null
        return OwnedResource(Resource(SlotResources.WORKSPACE, workspace.toString(), owner = null, workspace = workspace.toString()))
    }

    override fun notFoundCode(type: String): String =
        if (type == SlotResources.WORKSPACE) {
            "workspace_not_found"
        } else {
            records.notFoundCode(type)
        }

    override fun firmOfMissing(subject: Subject): String? = records.firmOfMissing(subject)
}
