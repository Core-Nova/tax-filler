package bg.taxfiller.identity.service

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.UserRecord
import bg.taxfiller.identity.UserRepository
import bg.taxfiller.identity.event.UserEventRecorder
import bg.taxfiller.identity.model.ExternalIdentity
import bg.taxfiller.identity.model.ExternalLinkOutcome
import bg.taxfiller.identity.model.ExternalProvider
import bg.taxfiller.identity.model.ExternalRefusal
import bg.taxfiller.identity.model.ExternalSignInOutcome
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.PendingExternal
import bg.taxfiller.identity.model.StaffRoles
import bg.taxfiller.identity.repository.ConsentRepository
import bg.taxfiller.identity.repository.ExternalIdentityRepository
import bg.taxfiller.messaging.LoginFailureReason
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/** Whether sign-in with Google can be used now: the flag is on and a client id is configured (GS04). */
@Service
class ExternalSignInAvailability(
    private val flags: FeatureFlags,
    private val props: IdentityProperties,
) {
    fun google(): Boolean = props.google.clientId.isNotBlank() && flags.enabled(FeatureFlags.GOOGLE_SIGN_IN)
}

/** The subject or the account changed between the callback and the terms page: the new account is not made. */
class ExternalLinkConflictException : RuntimeException("outside identity already linked")

/**
 * Decides what a validated Google identity signs in to (GS05, ADR 0002). Accounts are linked by (provider, subject), never
 * by address: a matching address only leads to a proof step. Staff accounts never use Google. Logs carry ids, never an address.
 */
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
@Service
class ExternalSignInService(
    private val users: UserRepository,
    private val links: ExternalIdentityRepository,
    private val consents: ConsentRepository,
    private val events: UserEventRecorder,
    private val notices: SecurityNotifier,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(ExternalSignInService::class.java)

    /** Where a Google sign-in goes: a known link, a proof of the matching account, a new account, or a refusal. */
    fun resolve(identity: ExternalIdentity): ExternalSignInOutcome {
        val email = identity.email?.trim()?.lowercase()
        if (!identity.emailVerified || email.isNullOrEmpty()) {
            failed(null, LoginFailureReason.UNVERIFIED)
            return ExternalSignInOutcome.Refused(ExternalRefusal.EMAIL_UNVERIFIED)
        }
        val linked = links.accountOf(identity.provider, identity.subject)?.let { users.findById(it) }
        if (linked != null) return signInTo(linked)
        val existing = users.findByEmail(email) ?: return ExternalSignInOutcome.NewAccount
        return proofOf(existing)
    }

    /** The interim state for [outcome], or null when the outcome needs none. */
    fun pendingFor(
        identity: ExternalIdentity,
        outcome: ExternalSignInOutcome,
    ): PendingExternal? {
        val until = clock.instant().plus(java.time.Duration.ofMinutes(props.google.pendingMinutes))
        return when (outcome) {
            is ExternalSignInOutcome.NeedsProof -> PendingExternal.Link(identity.provider, identity.subject, outcome.userId, until)
            ExternalSignInOutcome.NewAccount ->
                PendingExternal.SignUp(identity.provider, identity.subject, identity.email!!.trim().lowercase(), until)
            else -> null
        }
    }

    /** The waiting state of a link the owner [userId] started from the account page (ticket redeemed). */
    fun accountLink(userId: UUID): PendingExternal.LinkFromAccount =
        PendingExternal.LinkFromAccount(userId, clock.instant().plus(java.time.Duration.ofMinutes(props.google.pendingMinutes)))

    /** False when [pending] has run out. */
    fun isLive(pending: PendingExternal): Boolean = pending.expiresAt.isAfter(clock.instant())

    /**
     * The address of the account a waiting link needs the password of, to fill the sign-in form with. Read from the account
     * named in this browser's own interim state (never from the request), so it is shown only to the browser that has just
     * signed in at Google with a verified address equal to it. Null when the state ran out or the account is gone.
     */
    fun linkAddress(pending: PendingExternal.Link): String? = if (isLive(pending)) users.findById(pending.userId)?.email else null

    /**
     * Makes the account of a Google sign-up after the terms were accepted: verified address, no password, the terms
     * consent, the link. Null when the address got an account in the meantime; [ExternalLinkConflictException] (rolled
     * back) when the subject got linked in the meantime.
     */
    @Transactional
    fun createAccount(pending: PendingExternal.SignUp): UUID? {
        val id = UUID.randomUUID()
        if (!users.insertWithoutPassword(id, pending.email)) return null
        val now = clock.instant()
        if (!links.link(id, pending.provider, pending.subject, now)) throw ExternalLinkConflictException()
        consents.record(id, TERMS, props.termsVersion, now)
        events.userRegistered(id, UserEventRecorder.GOOGLE)
        events.userVerified(id, UserEventRecorder.GOOGLE)
        log.info("account created {} method=google", id)
        return id
    }

    /**
     * Makes the link a [PendingExternal.Link] waited for, once [userId] signed in with its password (and its second factor,
     * where it has one) in the same session. Another account, a staff account or an account that got a link meanwhile: nothing.
     */
    @Transactional
    fun completeProof(
        pending: PendingExternal.Link,
        userId: UUID,
    ): Boolean {
        if (pending.userId != userId || !isLive(pending) || isStaff(userId)) return false
        val user = users.findById(userId) ?: return false
        val now = clock.instant()
        if (!links.link(userId, pending.provider, pending.subject, now)) return false
        notices.signInMethodChanged(userId, user.email, now, linked = true)
        log.info("outside sign-in linked {} provider={} via=password", userId, pending.provider.wire)
        return true
    }

    /** Links the Google account of [identity] to the signed-in owner [userId], who started it from the account page (GS07). */
    @Transactional
    fun linkFromAccount(
        userId: UUID,
        identity: ExternalIdentity,
    ): ExternalLinkOutcome {
        val user = users.findById(userId) ?: return ExternalLinkOutcome.Refused(ExternalRefusal.NOT_ALLOWED)
        val refusal = linkRefusal(user, identity)
        if (refusal != null) return ExternalLinkOutcome.Refused(refusal)
        if (links.accountOf(identity.provider, identity.subject) == userId) return ExternalLinkOutcome.Linked
        val now = clock.instant()
        if (!links.link(userId, identity.provider, identity.subject, now)) return ExternalLinkOutcome.Refused(ExternalRefusal.IN_USE)
        notices.signInMethodChanged(userId, user.email, now, linked = true)
        log.info("outside sign-in linked {} provider={} via=account", userId, identity.provider.wire)
        return ExternalLinkOutcome.Linked
    }

    private fun linkRefusal(
        user: UserRecord,
        identity: ExternalIdentity,
    ): ExternalRefusal? {
        if (!identity.emailVerified) return ExternalRefusal.EMAIL_UNVERIFIED
        if (isStaff(user.id)) return ExternalRefusal.NOT_ALLOWED
        val owner = links.accountOf(identity.provider, identity.subject)
        if (owner != null && owner != user.id) return ExternalRefusal.IN_USE
        val hasOther = owner == null && links.linksOf(user.id).any { it.provider == identity.provider }
        return if (hasOther) ExternalRefusal.ALREADY_LINKED else null
    }

    private fun signInTo(user: UserRecord): ExternalSignInOutcome {
        if (isStaff(user.id)) return ExternalSignInOutcome.Refused(ExternalRefusal.NOT_ALLOWED)
        if (user.isLocked(clock.instant())) {
            failed(user.id, LoginFailureReason.LOCKED)
            return ExternalSignInOutcome.Refused(ExternalRefusal.LOCKED)
        }
        if (!user.emailVerified) {
            failed(user.id, LoginFailureReason.UNVERIFIED)
            return ExternalSignInOutcome.Refused(ExternalRefusal.ACCOUNT_UNVERIFIED)
        }
        return ExternalSignInOutcome.SignIn(user.id)
    }

    /** The address has an account and this subject is not linked: the account must be proved first, if it can be. */
    private fun proofOf(existing: UserRecord): ExternalSignInOutcome {
        val refusal =
            when {
                isStaff(existing.id) -> ExternalRefusal.NOT_ALLOWED
                !existing.emailVerified -> ExternalRefusal.ACCOUNT_UNVERIFIED
                existing.isLocked(clock.instant()) -> ExternalRefusal.LOCKED
                !existing.hasPassword -> ExternalRefusal.ALREADY_LINKED
                links.linksOf(existing.id).any { it.provider == ExternalProvider.GOOGLE } -> ExternalRefusal.ALREADY_LINKED
                else -> null
            }
        return refusal?.let { ExternalSignInOutcome.Refused(it) } ?: ExternalSignInOutcome.NeedsProof(existing.id)
    }

    private fun isStaff(userId: UUID): Boolean = StaffRoles.hasAny(users.roles(userId))

    /** A lost announcement must not turn a refused sign-in into a server error (as for the password form). */
    private fun failed(
        userId: UUID?,
        reason: String,
    ) {
        try {
            events.loginFailed(userId, reason, UserEventRecorder.GOOGLE)
        } catch (e: Exception) {
            log.warn("login.failed not recorded reason={} error={}", reason, e.javaClass.simpleName)
        }
    }

    companion object {
        const val TERMS = "terms"
    }
}
