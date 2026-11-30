package bg.taxfiller.identity.service

import bg.taxfiller.identity.DelegationInvitationNotifier
import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.UserRepository
import bg.taxfiller.identity.event.GrantEventRecorder
import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.identity.model.DelegationInvitation
import bg.taxfiller.identity.model.EmailHashes
import bg.taxfiller.identity.model.GrantStatus
import bg.taxfiller.identity.model.GrantTerms
import bg.taxfiller.identity.model.InvitationRequest
import bg.taxfiller.identity.model.NewInvitation
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.repository.DelegationGrantRepository
import bg.taxfiller.identity.repository.DelegationInvitationRepository
import bg.taxfiller.security.Role
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.authz.DenyReason
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/**
 * Invitations (N02): a client invites an accountant by e-mail with the terms of the future grant; the accountant
 * accepts with the single-use code from the mail (7 days) and the grant (N03) is created. The code and the address
 * are stored as SHA-256 only; neither is ever logged.
 */
@Service
class DelegationInvitationService(
    private val invitations: DelegationInvitationRepository,
    private val grants: DelegationGrantRepository,
    private val users: UserRepository,
    private val notifier: DelegationInvitationNotifier,
    private val events: GrantEventRecorder,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(DelegationInvitationService::class.java)
    private val zone: ZoneId = ZoneId.of(props.delegation.zone)

    /** Stores the invitation and asks for the mail after commit; returns the invitation (the code only goes into the mail). */
    @Transactional
    fun invite(
        clientUserId: UUID,
        request: InvitationRequest,
    ): DelegationInvitation {
        val now = clock.instant()
        val terms = validTerms(request, now)
        val client = users.findById(clientUserId) ?: throw NotFoundException("user_not_found")
        if (client.email.trim().equals(request.email.trim(), ignoreCase = true)) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "cannot_invite_self", "You cannot invite yourself")
        }
        val code = OneTimeTokens.generate()
        val expiresAt = now.plus(Duration.ofDays(props.delegation.invitationDays))
        val invitation =
            NewInvitation(UUID.randomUUID(), clientUserId, EmailHashes.of(request.email), OneTimeTokens.hash(code), terms, now, expiresAt)
        invitations.insert(invitation)
        val link = "${props.publicBaseUrl}${props.delegation.acceptPath}?code=$code"
        notifier.requestInvitation(clientUserId, request.email.trim(), link, expiresAt.atZone(zone).toLocalDate())
        log.info("delegation invitation created invitation={} client={}", invitation.id, clientUserId)
        return invitations.findById(invitation.id)!!
    }

    /** Ends an open invitation of the client; one that is accepted, cancelled or past its time is left as it is. */
    @Transactional
    fun cancel(invitationId: UUID) {
        if (invitations.cancel(invitationId)) log.info("delegation invitation cancelled invitation={}", invitationId)
    }

    /**
     * Turns the invitation into a grant for the accountant. Refused with 403 `permission_missing` when the account has
     * no ACCOUNTANT role. A code that is unknown, used, cancelled or past its time, or that was sent to another address,
     * is 404 `invitation_not_found`, all alike.
     */
    @Transactional
    fun accept(
        accountantUserId: UUID,
        code: String,
    ): DelegationGrant {
        if (Role.ACCOUNTANT !in users.roles(accountantUserId)) throw ForbiddenException(DenyReason.PERMISSION_MISSING.code)
        val accountant = users.findById(accountantUserId) ?: throw NotFoundException("user_not_found")
        val now = clock.instant()
        val invitation = invitations.findByCodeHashForUpdate(OneTimeTokens.hash(code))
        val usable =
            invitation != null &&
                invitation.isOpen(now) &&
                now.isBefore(invitation.terms.expiresAt) &&
                invitation.clientUserId != accountantUserId &&
                invitation.accountantEmailHash == EmailHashes.of(accountant.email)
        if (!usable) throw NotFoundException(INVITATION_NOT_FOUND)
        val grant =
            DelegationGrant(
                id = UUID.randomUUID(),
                clientUserId = invitation!!.clientUserId,
                accountantUserId = accountantUserId,
                terms = invitation.terms,
                status = GrantStatus.ACTIVE,
                createdAt = now,
                revokedAt = null,
                revokedBy = null,
            )
        grants.insert(grant, invitation.id)
        invitations.markAccepted(invitation.id, grant.id, now)
        events.created(grant)
        log.info("delegation grant created grant={} invitation={}", grant.id, invitation.id)
        return grant
    }

    /** Checks the asked terms: delegable scopes, at least one plausible year, country codes, an end within the limit. */
    private fun validTerms(
        request: InvitationRequest,
        now: Instant,
    ): GrantTerms {
        if (request.scopes.isEmpty() || !Scopes.ALL_DELEGABLE.containsAll(request.scopes)) {
            throw invalid("scope_not_delegable", "Choose what the accountant may do from the offered scopes")
        }
        if (request.taxYears.isEmpty() || request.taxYears.any { it !in MIN_YEAR..MAX_YEAR }) {
            throw invalid("tax_years_invalid", "Choose at least one tax year")
        }
        val countries =
            request.countries
                .map { it.uppercase() }
                .toSet()
                .ifEmpty { DEFAULT_COUNTRIES }
        if (countries.any { !COUNTRY.matches(it) }) throw invalid("countries_invalid", "Unknown country code")
        val today = now.atZone(zone).toLocalDate()
        if (request.lastDay.isBefore(today) || request.lastDay.isAfter(today.plusMonths(props.delegation.maxGrantMonths))) {
            throw invalid("grant_end_out_of_range", "Choose an end date within ${props.delegation.maxGrantMonths} months")
        }
        val end =
            request.lastDay
                .plusDays(1)
                .atStartOfDay(zone)
                .toInstant()
        return GrantTerms(request.scopes, request.taxYears, countries, end)
    }

    private fun invalid(
        code: String,
        title: String,
    ) = ProblemException(HttpStatus.BAD_REQUEST, code, title)

    companion object {
        const val INVITATION_NOT_FOUND = "invitation_not_found"
        private const val MIN_YEAR = 2020
        private const val MAX_YEAR = 2100
        private val COUNTRY = Regex("^[A-Z]{2}$")
        private val DEFAULT_COUNTRIES = setOf("BG")
    }
}
