package bg.taxfiller.identity.service

import bg.taxfiller.identity.mapper.AccountantMapper
import bg.taxfiller.identity.model.AcceptedDocument
import bg.taxfiller.identity.model.AccountantApplication
import bg.taxfiller.identity.model.AccountantDecisionReason
import bg.taxfiller.identity.model.AccountantProfile
import bg.taxfiller.identity.model.AccountantStatus
import bg.taxfiller.identity.repository.AccountantProfileRepository
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

/** Whether an account may work as an accountant: its profile was verified by staff (N01). */
interface AccountantVerification {
    fun isVerified(userId: UUID): Boolean
}

/**
 * A person's own accountant profile (N01): they submit a display name and an optional registration number, and change
 * them while the profile waits or after a rejection; each submission puts it back in the staff queue as pending. A
 * verified or suspended profile is decided by staff only (409 `accountant_profile_locked`), except one the person
 * suspended themselves by going back to a personal account (AC02): sending it again is a new upgrade request. The first
 * submission needs the accountant terms accepted at the version in force (V46), recorded in the same transaction.
 */
@Service
class AccountantProfileService(
    private val profiles: AccountantProfileRepository,
    private val mapper: AccountantMapper,
    private val acceptances: LegalAcceptanceService,
    private val clock: Clock,
) : AccountantVerification {
    private val log = LoggerFactory.getLogger(AccountantProfileService::class.java)

    override fun isVerified(userId: UUID): Boolean = profiles.isVerified(userId)

    fun get(userId: UUID): AccountantProfile = profiles.find(userId)?.let(mapper::toModel) ?: throw NotFoundException(PROFILE_NOT_FOUND)

    @Transactional
    fun submit(
        userId: UUID,
        application: AccountantApplication,
        accepted: List<AcceptedDocument>,
    ): AccountantProfile {
        val current = profiles.findForUpdate(userId)?.let(mapper::toModel)
        if (current != null && !editable(current)) throw ConflictException("accountant_profile_locked")
        acceptances.acceptWithProfile(userId, accepted)
        profiles.submit(userId, application.displayName, application.registrationNumber, clock.instant())
        log.info("accountant profile submitted user={} resubmission={}", userId, current != null)
        return get(userId)
    }

    /** Pending or rejected; or suspended because the person went back to personal themselves (AC02: a new upgrade request). */
    private fun editable(profile: AccountantProfile): Boolean =
        profile.status in EDITABLE ||
            (profile.status == AccountantStatus.SUSPENDED && profile.reason == AccountantDecisionReason.DOWNGRADED_BY_USER)

    companion object {
        const val PROFILE_NOT_FOUND = "accountant_profile_not_found"
        private val EDITABLE = setOf(AccountantStatus.PENDING, AccountantStatus.REJECTED)
    }
}
