package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.OwnedResource
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.authz.PermissionGuard
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Who may do what with a case, decided by the shared decision function (libs/security `PolicyDecider`) on the case's
 * taxpayer (AC01): the taxpayer in person, a delegate within the grant's scopes and years, and with flag
 * `accountant.taxpayer_access` also the custodian of the workspace that holds a managed taxpayer's case (AC05 token). As [ResourceOwnerLoader] it answers `@Requires` on the
 * case endpoints ([CaseResources.CASE], [CaseResources.CASE_STATUS]); service code that loads a case itself calls
 * [authorize] or [require]. A case the caller has no relationship to is reported as missing (404 `case_not_found`), so
 * its existence is not revealed.
 */
@Service
class CaseAccessService(
    private val cases: CaseRepository,
    private val guard: PermissionGuard,
    private val flags: FeatureFlags,
) : ResourceOwnerLoader {
    override fun load(
        type: String,
        id: String,
    ): OwnedResource? {
        if (type != CaseResources.CASE && type != CaseResources.CASE_STATUS) return null
        val caseId = runCatching { UUID.fromString(id) }.getOrNull() ?: return null
        return cases.find(caseId)?.let { OwnedResource(CaseResources.of(it, type, flags), it) }
    }

    override fun notFoundCode(type: String): String = CaseResources.CASE_NOT_FOUND

    /** Loads the case and checks every one of [permissions] on it as a [CaseResources.CASE]; the first refusal wins. */
    fun authorize(
        id: UUID,
        principal: Principal,
        vararg permissions: Permission,
    ): TaxCase = authorizeAs(CaseResources.CASE, id, principal, permissions.toList())

    /** As [authorize], for a status change: the data lock does not apply (the status machine decides). */
    fun authorizeStatusChange(
        id: UUID,
        principal: Principal,
        permission: Permission,
    ): TaxCase = authorizeAs(CaseResources.CASE_STATUS, id, principal, listOf(permission))

    /**
     * V49: the taxpayer in person may delete the case (`case.manage`). A resource type of its own, so the decision record
     * tells a deletion from a status change; which returns may be deleted is the deletion's own rule.
     */
    fun authorizeDeletion(
        id: UUID,
        principal: Principal,
    ): TaxCase = authorizeAs(CaseResources.CASE_DELETION, id, principal, listOf(Permission.CASE_MANAGE))

    /**
     * Checks one more permission for a status change of a case already loaded (send to the client, approve, send back,
     * abandon); as for [authorizeStatusChange] the data lock does not apply.
     */
    fun requireStatusChange(
        case: TaxCase,
        principal: Principal,
        permission: Permission,
    ) {
        guard.require(principal, permission, resource(case, CaseResources.CASE_STATUS), CaseResources.CASE_NOT_FOUND)
    }

    /** Checks one more permission on a case already loaded (reveal). */
    fun require(
        case: TaxCase,
        principal: Principal,
        permission: Permission,
    ) {
        guard.require(principal, permission, resource(case), CaseResources.CASE_NOT_FOUND)
    }

    fun allows(
        case: TaxCase,
        principal: Principal,
        permission: Permission,
    ): Boolean = guard.allows(principal, permission, resource(case))

    private fun authorizeAs(
        type: String,
        id: UUID,
        principal: Principal,
        permissions: List<Permission>,
    ): TaxCase {
        val case = cases.find(id) ?: guard.requireFound(principal, permissions, type, id.toString(), CaseResources.CASE_NOT_FOUND)
        guard.require(Subjects.of(principal), permissions, resource(case, type), CaseResources.CASE_NOT_FOUND)
        return case
    }

    /** The case as decided, with its taxpayer's tenancy when flag `accountant.taxpayer_access` is on (AC01). */
    private fun resource(
        case: TaxCase,
        type: String = CaseResources.CASE,
    ) = CaseResources.of(case, type, flags)
}
