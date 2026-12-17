package bg.taxfiller.identity.service

import bg.taxfiller.identity.ClientClaimNotifier
import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.entity.ManagedClientEntity
import bg.taxfiller.identity.entity.NewClientClaimEntity
import bg.taxfiller.identity.entity.NewManagedClientEntity
import bg.taxfiller.identity.event.TaxpayerEventRecorder
import bg.taxfiller.identity.event.TaxpayerEvents
import bg.taxfiller.identity.model.EmailHashes
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.ManagedClient
import bg.taxfiller.identity.model.ManagedClientStatus
import bg.taxfiller.identity.model.NewManagedClient
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.repository.ClientClaimRepository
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

/**
 * The managed clients of a workspace (AC06): create, list, archive and unarchive, and the claim link to the client's
 * own account. Who may is [ManagedClientAccess]; behind flag `accountant.workspace_clients` (off: 404 `not_found`).
 * The label and the address are encrypted ([SecretCipher]); the address is also kept as a hash to match the sign-up.
 * Creating a client takes no slot: billing-service counts slots per case and season from filing's `case.created`
 * (AC08). Logged: ids only.
 */
@Service
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
class ManagedClientService(
    private val clients: ManagedClientRepository,
    private val claims: ClientClaimRepository,
    private val access: ManagedClientAccess,
    private val cipher: SecretCipher,
    private val events: TaxpayerEventRecorder,
    private val notifier: ClientClaimNotifier,
    private val flags: FeatureFlags,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(ManagedClientService::class.java)
    private val zone: ZoneId = ZoneId.of(props.delegation.zone)

    /** Not read-only: the decision record joins the transaction (outbox). */
    @Transactional
    fun list(
        person: Subject.Person,
        workspaceId: UUID,
    ): List<ManagedClient> {
        requireOn()
        access.require(person, workspaceId, Permission.WORKSPACE_READ)
        return clients.listOf(workspaceId).map(::toModel)
    }

    @Transactional
    fun create(
        person: Subject.Person,
        workspaceId: UUID,
        new: NewManagedClient,
    ): ManagedClient {
        requireOn()
        access.require(person, workspaceId, Permission.CLIENT_CREATE)
        val actor = UUID.fromString(person.sub)
        val taxpayerId = UUID.randomUUID()
        val email = new.email?.trim()?.takeIf { it.isNotEmpty() }
        clients.insert(
            NewManagedClientEntity(
                taxpayerId = taxpayerId,
                workspaceId = workspaceId,
                displayNameCipher = cipher.encrypt(new.displayName.trim()),
                emailCipher = email?.let { cipher.encrypt(it) },
                emailHash = email?.let { EmailHashes.of(it) },
                createdBy = actor,
                createdAt = clock.instant(),
            ),
        )
        events.record(TaxpayerEvents.CREATED, taxpayerId, workspaceId, actor)
        log.info("managed client created taxpayer={} workspace={}", taxpayerId, workspaceId)
        return toModel(clients.find(workspaceId, taxpayerId)!!)
    }

    /** Archives ([archived] true) or brings back a client in custody; a claimed one is 409 `client_claimed`. */
    @Transactional
    fun setArchived(
        person: Subject.Person,
        workspaceId: UUID,
        taxpayerId: UUID,
        archived: Boolean,
    ): ManagedClient {
        requireOn()
        access.require(person, workspaceId, Permission.CLIENT_ARCHIVE, taxpayerId)
        val client = clients.find(workspaceId, taxpayerId) ?: throw NotFoundException(CLIENT_NOT_FOUND)
        if (client.claimedAt != null) throw ConflictException(CLIENT_CLAIMED, "The client has their own account now")
        val at = if (archived) clock.instant() else null
        if (clients.setArchived(taxpayerId, at)) {
            val subject = if (archived) TaxpayerEvents.ARCHIVED else TaxpayerEvents.UNARCHIVED
            events.record(subject, taxpayerId, workspaceId, UUID.fromString(person.sub))
            log.info("managed client archived={} taxpayer={}", archived, taxpayerId)
        }
        return toModel(clients.find(workspaceId, taxpayerId)!!)
    }

    /**
     * Sends the claim link to [email] (it becomes the contact address): a one-time code, [IdentityProperties.ManagedClients.claimDays]
     * days, replacing any open link. Archived clients may be invited (the data is theirs to claim); a claimed one is 409.
     */
    @Transactional
    fun invite(
        person: Subject.Person,
        workspaceId: UUID,
        taxpayerId: UUID,
        email: String,
    ): ManagedClient {
        requireOn()
        access.require(person, workspaceId, Permission.CLIENT_INVITE, taxpayerId)
        val client = clients.find(workspaceId, taxpayerId) ?: throw NotFoundException(CLIENT_NOT_FOUND)
        if (client.claimedAt != null) throw ConflictException(CLIENT_CLAIMED, "The client has their own account now")
        val address = email.trim()
        val now = clock.instant()
        val code = OneTimeTokens.generate()
        val expiresAt = now.plus(Duration.ofDays(props.managedClients.claimDays))
        val actor = UUID.fromString(person.sub)
        clients.setContact(taxpayerId, cipher.encrypt(address), EmailHashes.of(address), now)
        claims.cancelOpen(taxpayerId)
        claims.insert(
            NewClientClaimEntity(UUID.randomUUID(), taxpayerId, EmailHashes.of(address), OneTimeTokens.hash(code), expiresAt, actor, now),
        )
        val link = "${props.publicBaseUrl}${props.managedClients.claimPath}?code=$code"
        notifier.requestClaim(actor, address, link, expiresAt.atZone(zone).toLocalDate())
        log.info("managed client invited taxpayer={} workspace={}", taxpayerId, workspaceId)
        return toModel(clients.find(workspaceId, taxpayerId)!!)
    }

    private fun requireOn() {
        if (!flags.enabled(FeatureFlags.MANAGED_CLIENTS)) throw NotFoundException()
    }

    private fun toModel(entity: ManagedClientEntity): ManagedClient =
        ManagedClient(
            taxpayerId = entity.taxpayerId,
            workspaceId = entity.workspaceId,
            displayName = cipher.decrypt(entity.displayNameCipher),
            status =
                when {
                    entity.claimedAt != null -> ManagedClientStatus.CLAIMED
                    entity.archivedAt != null -> ManagedClientStatus.ARCHIVED
                    else -> ManagedClientStatus.ACTIVE
                },
            invited = entity.invitedAt != null,
            createdAt = entity.createdAt,
            archivedAt = entity.archivedAt,
            claimedAt = entity.claimedAt,
        )

    companion object {
        const val CLIENT_NOT_FOUND = "client_not_found"
        const val CLIENT_CLAIMED = "client_claimed"
    }
}
