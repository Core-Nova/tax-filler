package bg.taxfiller.identity.service

import bg.taxfiller.identity.ApprovalLinkNotifier
import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.entity.ApprovalLinkEntity
import bg.taxfiller.identity.entity.NewApprovalLinkEntity
import bg.taxfiller.identity.model.ApprovalBinding
import bg.taxfiller.identity.model.ApprovalLinkRequest
import bg.taxfiller.identity.model.ApprovalLinkStatus
import bg.taxfiller.identity.model.ApprovalLinkTokens
import bg.taxfiller.identity.model.ApprovalLinkView
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.repository.ApprovalLinkRepository
import bg.taxfiller.identity.repository.ManagedClientRepository
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Subject
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.ZoneId
import java.util.UUID

/** What issuing a link needs besides the decision: the stores, the cipher of the address and the mail. */
data class ApprovalLinkStores(
    val clients: ManagedClientRepository,
    val links: ApprovalLinkRepository,
    val cipher: SecretCipher,
    val notifier: ApprovalLinkNotifier,
)

/**
 * The workspace side of client approval by one-time link (AC07, flag `accountant.client_approval_link`; off: 404). A
 * member who may invite the client (`client.invite`: owner or preparer, accountant tier, in person; [ManagedClientAccess])
 * mails the managed client a link bound to one preparation (case, version, preparation). A newer link for the same case
 * revokes the open one. The client must be in custody (not archived, not claimed: a claimed client approves in person
 * with their own account) and have a contact address. The case facts come from the BFF, which read them from
 * filing-service with the custodian token; filing-service checks them again when the client decides, so a wrong or
 * stale binding can only fail there. Logged: ids only.
 */
@Service
class ApprovalLinkService(
    private val stores: ApprovalLinkStores,
    private val access: ManagedClientAccess,
    private val flags: FeatureFlags,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(ApprovalLinkService::class.java)
    private val zone: ZoneId = ZoneId.of(props.delegation.zone)

    @Transactional
    fun issue(
        person: Subject.Person,
        request: ApprovalLinkRequest,
    ): ApprovalLinkView {
        requireOn()
        access.require(person, request.workspaceId, Permission.CLIENT_INVITE, request.taxpayerId)
        val client = stores.clients.find(request.workspaceId, request.taxpayerId) ?: throw NotFoundException(CLIENT_NOT_FOUND)
        if (client.claimedAt !=
            null
        ) {
            throw ConflictException(ManagedClientService.CLIENT_CLAIMED, "The client approves with their own account")
        }
        if (client.archivedAt != null) throw ConflictException(CLIENT_ARCHIVED, "Bring the client back first")
        val address =
            client.emailCipher?.let { stores.cipher.decrypt(it) }
                ?: throw ConflictException(CONTACT_MISSING, "Add the client's address first")
        val now = clock.instant()
        val id = UUID.randomUUID()
        val (token, hash) = ApprovalLinkTokens.generate(id)
        val expiresAt = now.plus(Duration.ofDays(props.approvalLinks.days))
        val binding = request.binding
        stores.links.revokeOpenOfCase(binding.caseId)
        stores.links.insert(
            NewApprovalLinkEntity(
                id = id,
                taxpayerId = request.taxpayerId,
                workspaceId = request.workspaceId,
                caseId = binding.caseId,
                caseVersion = binding.caseVersion,
                preparationId = binding.preparationId,
                tokenHash = hash,
                expiresAt = expiresAt,
                createdBy = UUID.fromString(person.sub),
                createdAt = now,
            ),
        )
        val link = "${props.publicBaseUrl}${props.approvalLinks.path}/$token"
        stores.notifier.requestLink(request.taxpayerId, address, link, expiresAt.atZone(zone).toLocalDate())
        log.info("approval link sent link={} taxpayer={} case={}", id, request.taxpayerId, binding.caseId)
        return ApprovalLinkView(id, request.taxpayerId, binding, ApprovalLinkStatus.OPEN, expiresAt, now, null)
    }

    /** The client's links, newest first, so the workspace sees whether the last one was used, revoked or expired. */
    @Transactional
    fun list(
        person: Subject.Person,
        workspaceId: UUID,
        taxpayerId: UUID,
    ): List<ApprovalLinkView> {
        requireOn()
        access.require(person, workspaceId, Permission.WORKSPACE_READ, taxpayerId)
        stores.clients.find(workspaceId, taxpayerId) ?: throw NotFoundException(CLIENT_NOT_FOUND)
        return stores.links.listOf(taxpayerId, LIST_LIMIT).map(::toView)
    }

    private fun requireOn() {
        if (!flags.enabled(FeatureFlags.MANAGED_CLIENTS) || !flags.enabled(FeatureFlags.CLIENT_APPROVAL_LINK)) throw NotFoundException()
    }

    private fun toView(entity: ApprovalLinkEntity): ApprovalLinkView =
        ApprovalLinkView(
            id = entity.id,
            taxpayerId = entity.taxpayerId,
            binding = ApprovalBinding(entity.caseId, entity.caseVersion, entity.preparationId),
            status = ApprovalLinkStatus.of(entity.status),
            expiresAt = entity.expiresAt,
            createdAt = entity.createdAt,
            usedAt = entity.usedAt,
        )

    companion object {
        const val CLIENT_NOT_FOUND = ManagedClientService.CLIENT_NOT_FOUND
        const val CLIENT_ARCHIVED = "client_archived"
        const val CONTACT_MISSING = "client_contact_missing"
        private const val LIST_LIMIT = 20
    }
}
