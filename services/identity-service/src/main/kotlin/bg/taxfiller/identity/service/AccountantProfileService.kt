package bg.taxfiller.identity.service

import bg.taxfiller.identity.mapper.AccountantMapper
import bg.taxfiller.identity.model.AccountantApplication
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
 * verified or suspended profile is decided by staff only (409 `accountant_profile_locked`).
 */
@Service
class AccountantProfileService(
    private val profiles: AccountantProfileRepository,
    private val mapper: AccountantMapper,
    private val clock: Clock,
) : AccountantVerification {
    private val log = LoggerFactory.getLogger(AccountantProfileService::class.java)

    override fun isVerified(userId: UUID): Boolean = profiles.isVerified(userId)

    fun get(userId: UUID): AccountantProfile = profiles.find(userId)?.let(mapper::toModel) ?: throw NotFoundException(PROFILE_NOT_FOUND)

    @Transactional
    fun submit(
        userId: UUID,
        application: AccountantApplication,
    ): AccountantProfile {
        val current = profiles.findForUpdate(userId)?.let(mapper::toModel)
        if (current != null && current.status !in EDITABLE) throw ConflictException("accountant_profile_locked")
        profiles.submit(userId, application.displayName, application.registrationNumber, clock.instant())
        log.info("accountant profile submitted user={} resubmission={}", userId, current != null)
        return get(userId)
    }

    companion object {
        const val PROFILE_NOT_FOUND = "accountant_profile_not_found"
        private val EDITABLE = setOf(AccountantStatus.PENDING, AccountantStatus.REJECTED)
    }
}
