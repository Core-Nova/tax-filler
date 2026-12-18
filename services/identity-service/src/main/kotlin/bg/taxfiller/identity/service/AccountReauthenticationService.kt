package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.model.ExternalIdentity
import bg.taxfiller.identity.model.ExternalProvider
import bg.taxfiller.identity.model.LinkStart
import bg.taxfiller.identity.model.OneTimeTokens
import bg.taxfiller.identity.model.ReauthAttempt
import bg.taxfiller.identity.model.ReauthOutcome
import bg.taxfiller.identity.model.ReauthPurpose
import bg.taxfiller.identity.model.ReauthStartRefusal
import bg.taxfiller.identity.model.ReauthStartResult
import bg.taxfiller.identity.model.Reauthenticate
import bg.taxfiller.identity.repository.ExternalIdentityRepository
import bg.taxfiller.identity.repository.ReauthenticationRepository
import bg.taxfiller.identity.repository.UserRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * Proof of the person for deleting an account that has no password (ADR 0002 follow-up): the owner signs in again with
 * the Google account linked to it. The ticket is asked for with the owner's own token and bound to that token's session
 * (`sid`); the proof is recorded only when Google's `sub` is the linked one, lives [IdentityProperties.Google.reauthMinutes]
 * and is taken once, by a deletion from the same session; it also counts as a recent sign-in of that session (G17).
 * Logs carry ids only.
 */
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
@Service
class AccountReauthenticationService(
    private val attempts: ReauthenticationRepository,
    private val users: UserRepository,
    private val links: ExternalIdentityRepository,
    private val availability: ExternalSignInAvailability,
    private val props: IdentityProperties,
    private val recent: RecentSignIn,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(AccountReauthenticationService::class.java)

    /**
     * A ticket for `/login/google/confirm` (32 random bytes, only the SHA-256 stored, single use, the link ticket's
     * lifetime). Only for an account without a password: one with a password confirms with it, as before.
     */
    @Transactional
    fun start(
        userId: UUID,
        sessionId: String?,
    ): ReauthStartResult {
        if (!availability.google()) return ReauthStartResult(refusal = ReauthStartRefusal.UNAVAILABLE)
        val user = users.findById(userId) ?: return ReauthStartResult(refusal = ReauthStartRefusal.NOT_FOUND)
        if (user.hasPassword) return ReauthStartResult(refusal = ReauthStartRefusal.PASSWORD_SET)
        if (links.linksOf(userId).none { it.provider == ExternalProvider.GOOGLE }) {
            return ReauthStartResult(refusal = ReauthStartRefusal.NOT_LINKED)
        }
        if (sessionId.isNullOrBlank()) return ReauthStartResult(refusal = ReauthStartRefusal.NO_SESSION)
        val now = clock.instant()
        attempts.replaceOpen(userId, ReauthPurpose.DELETE_ACCOUNT, now, now.minus(KEEP_FOR))
        val ticket = OneTimeTokens.generate()
        val until = now.plus(Duration.ofMinutes(props.google.linkTicketMinutes))
        val attempt =
            ReauthAttempt(UUID.randomUUID(), userId, ReauthPurpose.DELETE_ACCOUNT, sessionId, OneTimeTokens.hash(ticket), until, now)
        attempts.insert(attempt)
        log.info("reauthentication started {}", userId)
        return ReauthStartResult(LinkStart("${props.issuer.trimEnd('/')}$CONFIRM_PATH?ticket=$ticket", until))
    }

    /** True when [ticket] is open; nothing is used up. */
    fun ticketIsOpen(ticket: String): Boolean = attempts.openTicketOwner(OneTimeTokens.hash(ticket), clock.instant()) != null

    /** Uses the ticket up and returns the waiting state for this browser's session, or null when it was not open. */
    @Transactional
    fun redeem(ticket: String): Reauthenticate? {
        val now = clock.instant()
        val (attemptId, userId) = attempts.redeemTicket(OneTimeTokens.hash(ticket), now) ?: return null
        return Reauthenticate(userId, attemptId, now.plus(Duration.ofMinutes(props.google.pendingMinutes)))
    }

    /** After Google: records the proof when the signed-in Google account is the one linked to the waiting account. */
    @Transactional
    fun confirm(
        pending: Reauthenticate,
        identity: ExternalIdentity,
    ): ReauthOutcome {
        val now = clock.instant()
        val outcome =
            when {
                !pending.expiresAt.isAfter(now) -> ReauthOutcome.FAILED
                links.accountOf(identity.provider, identity.subject) != pending.userId -> ReauthOutcome.OTHER_ACCOUNT
                !identity.emailVerified -> ReauthOutcome.EMAIL_UNVERIFIED
                else -> prove(pending, now)
            }
        log.info("reauthentication {} {}", outcome.param, pending.userId)
        return outcome
    }

    /** Records the proof; the session it was asked from has now signed in recently too (G17). */
    private fun prove(
        pending: Reauthenticate,
        now: Instant,
    ): ReauthOutcome {
        val until = now.plus(Duration.ofMinutes(props.google.reauthMinutes))
        val sessionId = attempts.prove(pending.attemptId, pending.userId, now, until) ?: return ReauthOutcome.FAILED
        recent.recordReauthentication(pending.userId, sessionId)
        return ReauthOutcome.CONFIRMED
    }

    /** Takes the live proof of [userId] made from [sessionId], once. */
    @Transactional
    fun consume(
        userId: UUID,
        sessionId: String?,
    ): Boolean {
        if (sessionId.isNullOrBlank()) return false
        return attempts.consumeProof(userId, sessionId, ReauthPurpose.DELETE_ACCOUNT, clock.instant())
    }

    companion object {
        const val CONFIRM_PATH = "/login/google/confirm"
        private val KEEP_FOR: Duration = Duration.ofDays(1)
    }
}
