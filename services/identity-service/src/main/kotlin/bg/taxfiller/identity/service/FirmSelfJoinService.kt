package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.event.SelfSignupEventRecorder
import bg.taxfiller.identity.model.AlreadyMemberException
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.SelfSignupDetails
import bg.taxfiller.identity.model.SelfSignupGoneException
import bg.taxfiller.identity.model.SelfSignupVerified
import bg.taxfiller.identity.model.SignupOrigin
import bg.taxfiller.identity.model.UnverifiedEmailException
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.repository.PortalContactRepository
import bg.taxfiller.identity.repository.SignupOriginRepository
import bg.taxfiller.identity.repository.UserRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * `POST /v1/firm-self-joins` (AF56, flag `portal.self_signup`): a signed-in person with a verified address asks to join a
 * firm from its public page. A member of the firm (also a former one) is refused with 409 `already_member`; an active
 * portal contact of the firm, or a request for the same firm still waiting for practice-service (a day), changes nothing.
 * Otherwise a verified origin row and `identity.firm.self_signup_verified.v1` in one transaction.
 */
@Transactional
class FirmSelfJoinService(
    private val origins: SignupOriginRepository,
    private val users: UserRepository,
    private val memberships: MembershipRepository,
    private val contacts: PortalContactRepository,
    private val events: SelfSignupEventRecorder,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(FirmSelfJoinService::class.java)

    fun join(
        userId: UUID,
        origin: SignupOrigin,
    ) {
        if (!flags.enabled(FeatureFlags.SELF_SIGNUP)) throw NotFoundException()
        val account = users.findById(userId) ?: throw NotFoundException("user_not_found")
        if (!account.emailVerified) throw UnverifiedEmailException()
        if (!origins.firmExists(origin.firmId)) throw NotFoundException("firm_not_found")
        if (memberships.findByFirmAndUser(origin.firmId, userId) != null) throw AlreadyMemberException()
        val now = clock.instant()
        val waiting = origins.pendingSince(userId, origin.firmId, now.minus(PENDING_FOR))
        if (contacts.isContact(userId, origin.firmId) || waiting != null) return
        val id = origins.insertVerified(userId, origin, now)
        events.verified(SelfSignupVerified(id, userId, origin.firmId, origin.pageVersion))
        log.info("firm self join requested signup={} firm={}", id, origin.firmId)
    }

    private companion object {
        val PENDING_FOR: Duration = Duration.ofDays(1)
    }
}

/**
 * `GET /v1/internal/self-signups/{signupId}` (AF56): practice-service reads one verified sign-up with its own machine token
 * (scope `signups:read`; `@ServiceCall` refuses everything else before this runs, and this checks again). Unknown, not yet
 * verified or of a deleted account: 404; taken up already (a portal contact now), or verified longer ago than the read
 * window (`self-signup.read-window`, 72 hours): 410 `gone`. The answer is personal data: nothing of it is logged.
 * [forgetUnclaimed] drops the sealed name and news tick of the sign-ups whose window ended (the sweep job).
 */
class SelfSignupReadService(
    private val origins: SignupOriginRepository,
    private val users: UserRepository,
    private val cipher: SecretCipher,
    private val flags: FeatureFlags,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(SelfSignupReadService::class.java)

    fun read(
        caller: Principal?,
        signupId: UUID,
    ): SelfSignupDetails {
        if (caller == null || !caller.isClientToken || Scopes.SIGNUPS_READ !in caller.scopes) {
            log.warn("self sign-up read refused client={}", caller?.azp)
            throw ForbiddenException(REFUSED)
        }
        if (!flags.enabled(FeatureFlags.SELF_SIGNUP)) throw NotFoundException()
        val origin = origins.findVerified(signupId) ?: throw NotFoundException()
        if (origin.joinedAt != null || isPastWindow(origin.verifiedAt)) throw SelfSignupGoneException()
        val account = users.findById(origin.userId) ?: throw NotFoundException()
        val name = origin.displayNameCipher?.let(cipher::decrypt)
        log.info("self sign-up read signup={} client={}", signupId, caller.azp)
        return SelfSignupDetails(origin.id, origin.userId, origin.firmId, account.email, name, origin.newsConsent)
    }

    /** The sweep: forgets the sign-ups nobody took up within the read window; returns how many. */
    fun forgetUnclaimed(): Int {
        val now = clock.instant()
        val forgotten = origins.forgetUnclaimed(now.minus(props.selfSignup.readWindow), now)
        if (forgotten > 0) log.info("self sign-ups forgotten count={}", forgotten)
        return forgotten
    }

    private fun isPastWindow(verifiedAt: Instant?): Boolean =
        verifiedAt == null || verifiedAt.plus(props.selfSignup.readWindow).isBefore(clock.instant())

    private companion object {
        const val REFUSED = "service_scope_required"
    }
}
