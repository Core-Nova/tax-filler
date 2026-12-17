package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.BillingPermissions
import bg.taxfiller.billing.model.Caller
import bg.taxfiller.billing.model.FailureReasons
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.MethodKinds
import bg.taxfiller.billing.model.MethodListView
import bg.taxfiller.billing.model.MethodSetupView
import bg.taxfiller.billing.model.MethodStatus
import bg.taxfiller.billing.model.PaymentProviders
import bg.taxfiller.billing.model.SavedMethod
import bg.taxfiller.billing.model.SetupRequest
import bg.taxfiller.billing.repository.AttemptStore
import bg.taxfiller.billing.repository.PortalDirectory
import bg.taxfiller.billing.repository.SavedMethodStore
import bg.taxfiller.security.authz.Decision
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.security.authz.Subjects
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.authz.PermissionGuard
import java.util.UUID

/** What saved methods work with: the access decision, the contact's accesses, the stores, the providers and the flags. */
data class SavedMethodParts(
    val guard: PermissionGuard,
    val directory: PortalDirectory,
    val methods: SavedMethodStore,
    val attempts: AttemptStore,
    val providers: PaymentProviders,
    val flags: FeatureFlags,
)

/**
 * A client group's saved payment methods as its portal contacts manage them (AF40): a card (`billing.saved_methods`)
 * and a direct-debit mandate (`billing.direct_debit`), one active of each per client group. Saving opens the payment
 * provider's hosted page (PCI SAQ-A: card numbers and IBANs never reach this service) and the method turns active
 * when the provider's signed notice confirms it; a newer method of a kind replaces the older one. The list is decided
 * per client group with `portal.read`; saving and removing with `portal.pay` on the method's client group (a member is
 * 403, a group the contact has no access to 404). Removing forgets the provider's token and cancels the mandate's
 * scheduled collections. With both flags off for the firm the routes answer 404, as does a kind whose flag is off.
 */
class SavedMethodService(
    core: RecordCore,
    private val parts: SavedMethodParts,
) {
    private val transactions = core.transactions
    private val clock = core.clock

    fun list(caller: Caller): MethodListView {
        val offered = offered(caller)
        if (offered.isEmpty()) throw NotFoundException()
        val principal = caller.principal ?: throw NotFoundException()
        if (!caller.isContact) parts.guard.require(principal, Permission.PORTAL_READ, firmResource(caller))
        return transactions.inFirm(caller.firmId) {
            val clients =
                parts.directory
                    .grants(caller.firmId, caller.sub)
                    .map { it.clientId }
                    .distinct()
                    .filter { decide(caller, it, BillingPermissions.PORTAL_READ) is Decision.Allow }
            val items = parts.methods.activeOf(caller.firmId, clients).filter { it.kind in offered }
            MethodListView(items, offered)
        }
    }

    fun setup(
        caller: Caller,
        clientId: UUID,
        kind: String,
    ): MethodSetupView {
        if (kind !in offered(caller)) throw NotFoundException()
        requirePay(caller, clientId)
        val provider = parts.providers.default()
        val id = UUID.randomUUID()
        val started = provider.startSetup(SetupRequest(id, kind))
        val method =
            SavedMethod(
                id = id,
                firmId = caller.firmId,
                clientId = clientId,
                kind = kind,
                status = MethodStatus.PENDING,
                provider = provider.name,
                setupRef = started.providerRef,
                setupUrl = started.url,
                createdBy = caller.actorId,
                createdAt = clock.instant(),
            )
        transactions.inFirm(caller.firmId) { parts.methods.insert(method) }
        return MethodSetupView(method, started.url)
    }

    fun remove(
        caller: Caller,
        id: UUID,
    ) {
        val offered = offered(caller)
        val token =
            transactions.inFirm(caller.firmId) {
                val method = parts.methods.findForUpdate(caller.firmId, id)
                if (method == null || method.status == MethodStatus.REMOVED || method.kind !in offered) throw NotFoundException()
                requirePay(caller, method.clientId)
                val now = clock.instant()
                parts.methods.remove(caller.firmId, id, caller.actorId, now)
                parts.attempts.cancelScheduled(caller.firmId, id, FailureReasons.METHOD_REMOVED, now)
                method.providerToken?.let { method.provider to it }
            }
        token?.let { (provider, value) -> parts.providers.of(provider)?.detach(value) }
    }

    /** The kinds of method the caller's firm offers now (by flag, the firm as targeting key). */
    fun offered(caller: Caller): List<String> {
        val firm = caller.firmId.toString()
        val roles = caller.principal?.wsRoles.orEmpty()
        return MethodKinds.ALL.sorted().filter { parts.flags.enabled(MethodKinds.flagOf(it), firm, roles) }
    }

    /** Fails unless [caller] is a contact of [clientId] holding `portal.pay` there (no access: 404; a member: 403). */
    private fun requirePay(
        caller: Caller,
        clientId: UUID,
    ) {
        val principal = caller.principal ?: throw NotFoundException()
        if (!caller.isContact) parts.guard.require(principal, Permission.PORTAL_PAY, firmResource(caller))
        val granted =
            transactions.inFirm(
                caller.firmId,
            ) { parts.directory.grants(caller.firmId, caller.sub).any { it.clientId == clientId } }
        if (!granted) throw NotFoundException()
        val decision = decide(caller, clientId, BillingPermissions.PORTAL_PAY)
        if (decision is Decision.Deny) {
            if (decision.reason == DenyReason.NOT_FOUND) throw NotFoundException()
            throw ForbiddenException(decision.reason.code)
        }
    }

    private fun decide(
        caller: Caller,
        clientId: UUID,
        permission: String,
    ): Decision {
        val principal = caller.principal ?: return Decision.Deny(DenyReason.NOT_FOUND)
        return parts.guard.decide(
            Subjects.of(principal),
            listOf(Permission.fromKey(permission)!!),
            ClientReferences.resourceOf(caller.firmId, clientId),
        )
    }

    private fun firmResource(caller: Caller): Resource =
        Resource(ResourceTypes.FIRM, caller.firmId.toString(), owner = null, firm = caller.firmId.toString())
}
