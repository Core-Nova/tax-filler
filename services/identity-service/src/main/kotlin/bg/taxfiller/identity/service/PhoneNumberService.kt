package bg.taxfiller.identity.service

import bg.taxfiller.identity.entity.PhoneVerificationEntity
import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.model.PhoneCodeSent
import bg.taxfiller.identity.model.PhoneCodes
import bg.taxfiller.identity.model.PhoneNumbers
import bg.taxfiller.identity.model.PhoneStatus
import bg.taxfiller.identity.repository.PhoneNumberRepository
import bg.taxfiller.identity.repository.PhoneVerificationRepository
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** How a number is kept: sealed for reading back, and keyed hashes for the throttle and the codes. */
data class PhoneCrypto(
    val cipher: SecretCipher,
    val hasher: PhoneHasher,
)

/**
 * The account's phone number (AF21), by its owner in person, behind the flag `identity.phone_number` (off: 404). A number
 * is E.164 only; setting one needs a recent sign-in (as the e-mail change does), stores it unverified and texts a
 * [PhoneCodes.LENGTH]-digit code through notification-service. The code works [CODE_LIFETIME], once, for
 * [MAX_ATTEMPTS] tries; only its keyed hash is stored. Codes are limited per account (one per [RESEND_INTERVAL],
 * [PER_ACCOUNT_DAILY] a day) and per number ([PER_NUMBER_DAILY] a day by any account: past it, nothing is texted and the
 * answer does not say so). The number is never logged.
 */
@Service
class PhoneNumberService(
    private val phones: PhoneNumberRepository,
    private val codes: PhoneVerificationRepository,
    private val crypto: PhoneCrypto,
    private val recent: RecentSignIn,
    private val notifier: PhoneCodeNotifier,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(PhoneNumberService::class.java)

    /** The owner's number, whether it is verified, and until when an open code works. */
    fun status(userId: UUID): PhoneStatus {
        requireOn()
        val phone = phones.find(userId) ?: return PhoneStatus(null, null, null)
        val open = if (phone.verifiedAt == null) codes.findOpen(userId, clock.instant()) else null
        return PhoneStatus(crypto.cipher.decrypt(phone.phoneCipher), phone.verifiedAt, open?.expiresAt)
    }

    /**
     * Sets [rawNumber] as the account's number, not verified, and texts a code. 400 `invalid_phone` for anything but E.164,
     * 400 `same_phone` for the verified number the account already has, 403 `reauthentication_required` without a recent
     * sign-in of [sessionId], 429 `too_many_requests` past the account's limits. A change of number un-verifies it at once.
     */
    @Transactional
    fun start(
        userId: UUID,
        sessionId: String?,
        rawNumber: String,
    ): PhoneCodeSent {
        requireOn()
        if (!PhoneNumbers.isE164(rawNumber)) throw ProblemException(HttpStatus.BAD_REQUEST, INVALID_PHONE, "Not an international number")
        recent.require(userId, sessionId)
        val current = phones.find(userId)
        if (current?.verifiedAt != null && crypto.cipher.decrypt(current.phoneCipher) == rawNumber) {
            throw ProblemException(HttpStatus.BAD_REQUEST, "same_phone", "This is already the account's number")
        }
        val now = clock.instant()
        requireAccountAllowance(userId, now)
        phones.replace(userId, crypto.cipher.encrypt(rawNumber), now)
        log.info("phone number set unverified {}", userId)
        return sendCode(userId, rawNumber, now)
    }

    /** Texts a new code for the unverified number; 409 `no_pending_phone` when there is none, 429 past the limits. */
    @Transactional
    fun resend(userId: UUID): PhoneCodeSent {
        requireOn()
        val phone =
            phones.find(userId)?.takeIf { it.verifiedAt == null }
                ?: throw ConflictException(NO_PENDING, "No number waits for a code")
        val now = clock.instant()
        requireAccountAllowance(userId, now)
        return sendCode(userId, crypto.cipher.decrypt(phone.phoneCipher), now)
    }

    /**
     * Confirms the open code: the number becomes verified. 400 `invalid_code` for a wrong, malformed, expired, used or
     * replaced code (or none); the try that uses up the last attempt ends the code with 429 `too_many_attempts`. Attempts
     * are counted before the comparison and kept when the answer is an error.
     */
    @Transactional(noRollbackFor = [ProblemException::class])
    fun confirm(
        userId: UUID,
        code: String,
    ): PhoneStatus {
        requireOn()
        val now = clock.instant()
        val open = codes.findOpen(userId, now) ?: throw invalidCode()
        if (!PhoneCodes.isWellFormed(code)) throw invalidCode()
        val used = codes.takeAttempt(open.id, MAX_ATTEMPTS) ?: throw invalidCode()
        if (!PhoneCodes.sameHash(open.codeHash, crypto.hasher.codeHash(open.id, code))) throw wrongCode(open, used, now)
        if (!codes.markUsed(open.id, now) || !phones.markVerified(userId, now)) throw invalidCode()
        log.info("phone number verified {}", userId)
        return status(userId)
    }

    /** Removes the number and ends any open code; answers the same when there was none. Needs no recent sign-in. */
    @Transactional
    fun remove(userId: UUID) {
        requireOn()
        codes.endOpen(userId, clock.instant())
        if (phones.delete(userId)) log.info("phone number removed {}", userId)
    }

    private fun sendCode(
        userId: UUID,
        number: String,
        now: Instant,
    ): PhoneCodeSent {
        codes.purgeBefore(now.minus(KEEP_FOR))
        codes.endOpen(userId, now)
        val index = crypto.hasher.index(number)
        val sendable = codes.sentToNumberSince(index, now.minus(DAY)) < PER_NUMBER_DAILY
        val id = UUID.randomUUID()
        val code = PhoneCodes.generate()
        val expiresAt = now.plus(CODE_LIFETIME)
        codes.insert(PhoneVerificationEntity(id, userId, index, crypto.hasher.codeHash(id, code), now, expiresAt))
        if (sendable) notifier.sendCode(userId, number, code)
        return PhoneCodeSent(expiresAt, now.plus(RESEND_INTERVAL))
    }

    private fun requireAccountAllowance(
        userId: UUID,
        now: Instant,
    ) {
        val last = codes.lastSentAt(userId)
        val tooSoon = last != null && last.plus(RESEND_INTERVAL).isAfter(now)
        if (tooSoon || codes.sentToAccountSince(userId, now.minus(DAY)) >= PER_ACCOUNT_DAILY) {
            throw ProblemException(HttpStatus.TOO_MANY_REQUESTS, "too_many_requests", "Try again later")
        }
    }

    private fun wrongCode(
        open: PhoneVerificationEntity,
        used: Int,
        now: Instant,
    ): ProblemException {
        if (used < MAX_ATTEMPTS) return invalidCode()
        codes.end(open.id, now)
        return ProblemException(HttpStatus.TOO_MANY_REQUESTS, "too_many_attempts", "Ask for a new code")
    }

    private fun requireOn() {
        if (!flags.enabled(FeatureFlags.PHONE_NUMBER)) throw NotFoundException()
    }

    private fun invalidCode() = ProblemException(HttpStatus.BAD_REQUEST, "invalid_code", "This code is not valid")

    companion object {
        const val INVALID_PHONE = "invalid_phone"
        const val NO_PENDING = "no_pending_phone"
        const val MAX_ATTEMPTS = 5
        const val PER_ACCOUNT_DAILY = 5
        const val PER_NUMBER_DAILY = 5
        val CODE_LIFETIME: Duration = Duration.ofMinutes(10)
        val RESEND_INTERVAL: Duration = Duration.ofSeconds(60)
        val DAY: Duration = Duration.ofHours(24)
        val KEEP_FOR: Duration = Duration.ofDays(2)
    }
}
