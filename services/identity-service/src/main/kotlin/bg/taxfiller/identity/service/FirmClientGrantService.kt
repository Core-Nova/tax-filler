package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.event.GrantEventRecorder
import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.FirmClientGrantOutcome
import bg.taxfiller.identity.model.FirmClientGrantRequest
import bg.taxfiller.identity.model.FirmRoleRules
import bg.taxfiller.identity.model.GrantStatus
import bg.taxfiller.identity.model.GrantTerms
import bg.taxfiller.identity.model.GranteeKind
import bg.taxfiller.identity.repository.DelegationGrantRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.repository.PortalContactRepository
import bg.taxfiller.security.Scopes
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/**
 * AF57 (flag `portal.questionnaire`): a portal contact gives the firm she is an active contact of a grant (`granteeKind
 * firm`) for her return, in person. It is the grant an accepted invitation with `forFirm` would make, without the
 * invitation: the firm's working members use it by token exchange, filing-service finds it in her `GET /v1/delegations`,
 * and she sees and ends it there (`DELETE /v1/delegations/{id}`). A live grant to the firm that already covers the year,
 * the country and the scopes is answered again instead of a second one; requests at once wait for each other (advisory
 * lock on client and firm). The grant names the firm's longest-standing
 * active partner as `accountantUserId` (the column and the grant events need an account; nobody accepted).
 * `identity.grant.created.v1` goes through the outbox in the same transaction.
 */
@Service
class FirmClientGrantService(
    private val grants: DelegationGrantRepository,
    private val contacts: PortalContactRepository,
    private val memberships: MembershipRepository,
    private val events: GrantEventRecorder,
    private val flags: FeatureFlags,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(FirmClientGrantService::class.java)
    private val zone: ZoneId = ZoneId.of(props.delegation.zone)

    @Transactional
    fun give(
        clientUserId: UUID,
        request: FirmClientGrantRequest,
    ): FirmClientGrantOutcome {
        if (!flags.enabled(FeatureFlags.QUESTIONNAIRE)) throw NotFoundException()
        val now = clock.instant()
        val terms = validTerms(request, now)
        if (!contacts.isContact(clientUserId, request.firmId)) throw ForbiddenException(NOT_A_CONTACT)
        grants.lockClientFirm(clientUserId, request.firmId)
        val existing = grants.listGiven(clientUserId).firstOrNull { covers(it, request, now) }
        if (existing != null) return FirmClientGrantOutcome(existing, created = false)
        val grant =
            DelegationGrant(
                id = UUID.randomUUID(),
                clientUserId = clientUserId,
                accountantUserId = partnerOf(request.firmId),
                terms = terms,
                status = GrantStatus.ACTIVE,
                createdAt = now,
                revokedAt = null,
                revokedBy = null,
                granteeKind = GranteeKind.FIRM,
                firmId = request.firmId,
            )
        grants.insert(grant, null)
        events.created(grant)
        log.info("firm client grant created grant={} firm={} client={}", grant.id, request.firmId, clientUserId)
        return FirmClientGrantOutcome(grant, created = true)
    }

    /** A live grant to the same firm that already allows everything asked for that year and country. */
    private fun covers(
        grant: DelegationGrant,
        request: FirmClientGrantRequest,
        now: Instant,
    ): Boolean =
        grant.granteeKind == GranteeKind.FIRM &&
            grant.firmId == request.firmId &&
            grant.isLive(now) &&
            request.taxYear in grant.terms.taxYears &&
            request.country.uppercase() in grant.terms.countries &&
            grant.terms.scopes.containsAll(request.scopes)

    /** The firm's longest-standing active partner (every firm keeps one, `last_partner`). */
    private fun partnerOf(firmId: UUID): UUID =
        memberships
            .listByFirm(firmId, MEMBER_LIMIT)
            .firstOrNull { it.isActive && FirmRoleRules.PARTNER in it.roles }
            ?.userId ?: throw NotFoundException("firm_not_found")

    /** Delegable scopes, a plausible year, a served country and an end within the limit (as for an invitation). */
    private fun validTerms(
        request: FirmClientGrantRequest,
        now: Instant,
    ): GrantTerms {
        if (request.scopes.isEmpty() || !Scopes.ALL_DELEGABLE.containsAll(request.scopes)) {
            throw invalid("scope_not_delegable", "Choose what the firm may do from the offered scopes")
        }
        if (request.taxYear !in MIN_YEAR..MAX_YEAR) throw invalid("tax_years_invalid", "Choose a tax year")
        val country = request.country.uppercase()
        if (!DelegationInvitationService.countriesServed(setOf(country), props.delegation.countries)) {
            throw invalid(DelegationInvitationService.COUNTRIES_INVALID, "Unknown country code")
        }
        val today = now.atZone(zone).toLocalDate()
        val latest = today.plusMonths(props.delegation.maxGrantMonths)
        val lastDay = request.lastDay ?: latest
        if (lastDay.isBefore(today) || lastDay.isAfter(latest)) {
            throw invalid("grant_end_out_of_range", "Choose an end date within ${props.delegation.maxGrantMonths} months")
        }
        val end =
            lastDay
                .plusDays(1)
                .atStartOfDay(zone)
                .toInstant()
        return GrantTerms(request.scopes, setOf(request.taxYear), setOf(country), end)
    }

    private fun invalid(
        code: String,
        title: String,
    ) = ProblemException(HttpStatus.BAD_REQUEST, code, title)

    private companion object {
        const val NOT_A_CONTACT = "not_a_contact"
        const val MEMBER_LIMIT = 500
        const val MIN_YEAR = 2020
        const val MAX_YEAR = 2100
    }
}
