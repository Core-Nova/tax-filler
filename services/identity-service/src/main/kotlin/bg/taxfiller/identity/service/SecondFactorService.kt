package bg.taxfiller.identity.service

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.entity.TotpEntity
import bg.taxfiller.identity.event.UserEventRecorder
import bg.taxfiller.identity.model.ActivationResult
import bg.taxfiller.identity.model.Base32
import bg.taxfiller.identity.model.CodeOutcome
import bg.taxfiller.identity.model.MfaStatus
import bg.taxfiller.identity.model.Totp
import bg.taxfiller.identity.repository.AdminUserRepository
import bg.taxfiller.identity.repository.TotpRepository
import bg.taxfiller.messaging.LoginFailureReason
import org.springframework.security.crypto.password.PasswordEncoder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** Checks a typed code against a TOTP secret inside the allowed window; returns the matching time step. */
@Service
class TotpCodeChecker(
    private val clock: Clock,
) {
    /** The step whose code equals [code] (current step and one either side), or null. */
    fun matchingStep(
        secret: ByteArray,
        code: String,
    ): Long? {
        val now = Totp.stepAt(clock.instant())
        val typed = code.toByteArray()
        var found: Long? = null
        // every candidate is compared, so timing does not reveal which step matched
        for (step in (now - WINDOW)..(now + WINDOW)) {
            if (MessageDigest.isEqual(Totp.code(secret, step).toByteArray(), typed)) found = step
        }
        return found
    }

    private companion object {
        const val WINDOW = 1L
    }
}

/**
 * Decides whether a second-factor code is good: a TOTP code (each time step usable once) or a
 * single-use recovery code. Wrong codes are counted per account and lock code checks for a while.
 */
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
@Service
class SecondFactorService(
    private val totp: TotpRepository,
    private val cipher: SecretCipher,
    private val checker: TotpCodeChecker,
    private val recovery: RecoveryCodes,
    private val events: UserEventRecorder,
    private val users: AdminUserRepository,
    private val notices: SecurityNotifier,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    /** Checks a code at sign-in against the confirmed second factor; a refused code is announced as `user.login_failed`. */
    @Transactional
    fun verify(
        userId: UUID,
        rawCode: String,
    ): CodeOutcome {
        val row = totp.find(userId)?.takeIf { it.confirmed }
        val outcome = if (row == null) CodeOutcome.INVALID else attempt(row) { acceptsTotpOrRecovery(row, rawCode) }
        when (outcome) {
            CodeOutcome.OK -> Unit
            CodeOutcome.INVALID -> events.loginFailed(userId, LoginFailureReason.MFA_FAILED)
            CodeOutcome.LOCKED -> events.loginFailed(userId, LoginFailureReason.LOCKED)
        }
        return outcome
    }

    /** Checks the first code of a new enrolment; on success the second factor is switched on and recovery codes are issued. */
    @Transactional
    fun activate(
        userId: UUID,
        rawCode: String,
    ): ActivationResult {
        val row = totp.find(userId)?.takeIf { !it.confirmed } ?: return ActivationResult(CodeOutcome.INVALID)
        val outcome = attempt(row) { acceptsTotp(row, rawCode) }
        if (outcome != CodeOutcome.OK) return ActivationResult(outcome)
        totp.confirm(userId, clock.instant())
        return ActivationResult(CodeOutcome.OK, recovery.issue(userId)).also { announce(userId) }
    }

    /** New recovery codes, after proving possession of the authenticator; the old ones stop working. */
    @Transactional
    fun regenerateRecoveryCodes(
        userId: UUID,
        rawCode: String,
    ): ActivationResult {
        val row = totp.find(userId)?.takeIf { it.confirmed } ?: return ActivationResult(CodeOutcome.INVALID)
        val outcome = attempt(row) { acceptsTotp(row, rawCode) }
        if (outcome != CodeOutcome.OK) return ActivationResult(outcome)
        return ActivationResult(outcome, recovery.issue(userId)).also { announce(userId) }
    }

    private fun announce(userId: UUID) {
        users.findById(userId)?.let { notices.twoFactorChanged(userId, it.email, clock.instant()) }
    }

    fun status(userId: UUID): MfaStatus {
        val row = totp.find(userId)
        val enabled = row?.confirmed == true
        return MfaStatus(enabled, if (enabled) totp.unusedRecoveryCodes(userId).size else 0)
    }

    private fun attempt(
        row: TotpEntity,
        check: () -> Boolean,
    ): CodeOutcome {
        val now = clock.instant()
        if (row.lockedUntil?.isAfter(now) == true) return CodeOutcome.LOCKED
        if (check()) {
            if (row.failedAttempts != 0 || row.lockedUntil != null) totp.resetFailures(row.userId)
            return CodeOutcome.OK
        }
        totp.registerFailure(row.userId, now, props.mfa.maxFailedAttempts, Duration.ofMinutes(props.mfa.lockMinutes))
        return CodeOutcome.INVALID
    }

    private fun acceptsTotpOrRecovery(
        row: TotpEntity,
        rawCode: String,
    ): Boolean = if (looksLikeTotp(rawCode)) acceptsTotp(row, rawCode) else recovery.consume(row.userId, rawCode)

    private fun acceptsTotp(
        row: TotpEntity,
        rawCode: String,
    ): Boolean {
        if (!looksLikeTotp(rawCode)) return false
        val secret = Base32.decode(cipher.decrypt(row.secretCipher))
        val step = checker.matchingStep(secret, rawCode.trim()) ?: return false
        // the conditional update is the replay guard: a step already used (or an older one) is refused
        return totp.advanceStep(row.userId, step)
    }

    private fun looksLikeTotp(rawCode: String): Boolean = rawCode.trim().let { it.length == Totp.DIGITS && it.all(Char::isDigit) }
}

/** Generates, stores (hashed with Argon2id) and redeems the single-use recovery codes. */
@Service
class RecoveryCodes(
    private val totp: TotpRepository,
    private val encoder: PasswordEncoder,
    private val clock: Clock,
) {
    private val random = SecureRandom()

    /** Replaces the account's codes with [COUNT] new ones and returns them in the form shown to the user. */
    fun issue(userId: UUID): List<String> {
        val codes = List(COUNT) { newCode() }
        totp.replaceRecoveryCodes(userId, codes.map { encoder.encode(it) }, clock.instant())
        return codes.map { "${it.substring(0, HALF)}-${it.substring(HALF)}" }
    }

    /** Redeems a code once; false when it is unknown or already used. */
    fun consume(
        userId: UUID,
        typed: String,
    ): Boolean {
        val candidate = typed.lowercase().filter { it != '-' && !it.isWhitespace() }
        if (candidate.length != LENGTH) return false
        val match = totp.unusedRecoveryCodes(userId).firstOrNull { encoder.matches(candidate, it.codeHash) } ?: return false
        return totp.consumeRecoveryCode(match.id, clock.instant())
    }

    private fun newCode(): String = String(CharArray(LENGTH) { ALPHABET[random.nextInt(ALPHABET.length)] })

    companion object {
        const val COUNT = 10
        private const val LENGTH = 10
        private const val HALF = 5
        private const val ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
    }
}
