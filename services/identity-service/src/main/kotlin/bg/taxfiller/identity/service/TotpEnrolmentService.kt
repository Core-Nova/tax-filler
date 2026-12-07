package bg.taxfiller.identity.service

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.model.Base32
import bg.taxfiller.identity.model.MfaRequirement
import bg.taxfiller.identity.model.StaffRoles
import bg.taxfiller.identity.model.Totp
import bg.taxfiller.identity.model.TotpEnrolment
import bg.taxfiller.identity.repository.AdminUserRepository
import bg.taxfiller.identity.repository.MembershipRepository
import bg.taxfiller.identity.repository.TotpRepository
import bg.taxfiller.web.NotFoundException
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.util.UriUtils
import java.security.SecureRandom
import java.time.Clock
import java.util.UUID

/** The account already has a confirmed second factor; it must be removed before a new secret is made. */
class MfaAlreadyEnabledException : RuntimeException("second factor already enabled")

/** Creates the TOTP secret and the otpauth URI; confirming it is [SecondFactorService.activate]. */
@Service
class TotpEnrolmentService(
    private val totp: TotpRepository,
    private val users: AdminUserRepository,
    private val cipher: SecretCipher,
    private val props: IdentityProperties,
    private val clock: Clock,
) {
    private val random = SecureRandom()

    /**
     * Starts enrolment, or returns the pending secret again so that reloading the page does not
     * invalidate what the user already scanned. Rendering the QR code is the client's job.
     */
    @Transactional
    fun begin(userId: UUID): TotpEnrolment {
        val email = users.findById(userId)?.email ?: throw NotFoundException("user_not_found")
        val existing = totp.find(userId)
        if (existing?.confirmed == true) throw MfaAlreadyEnabledException()
        val secret =
            if (existing != null) {
                cipher.decrypt(existing.secretCipher)
            } else {
                Base32.encode(ByteArray(SECRET_BYTES).also(random::nextBytes)).also {
                    totp.insertPending(userId, cipher.encrypt(it), clock.instant())
                }
            }
        return TotpEnrolment(secret, uri(email, secret))
    }

    private fun uri(
        email: String,
        secret: String,
    ): String {
        val issuer = UriUtils.encode(props.mfa.issuerLabel, Charsets.UTF_8)
        val label = "$issuer:${UriUtils.encode(email, Charsets.UTF_8)}"
        return "otpauth://totp/$label?secret=$secret&issuer=$issuer&algorithm=SHA1&digits=${Totp.DIGITS}&period=${Totp.STEP_SECONDS}"
    }

    private companion object {
        const val SECRET_BYTES = 20
    }
}

/** What an account has to do after its password was accepted: nothing, enter a code, or enrol first. */
@Service
class MfaPolicy(
    private val users: AdminUserRepository,
    private val memberships: MembershipRepository,
) {
    /** Staff and active members of a firm (AX04: every firm role needs a second factor) enrol at sign-in when they have none. */
    fun requirementFor(userId: UUID): MfaRequirement {
        val enabled = users.findById(userId)?.mfaEnabled == true
        if (enabled) return MfaRequirement.VERIFY
        val mustHave = StaffRoles.hasAny(users.roles(userId)) || memberships.hasAnyActive(userId)
        return if (mustHave) MfaRequirement.ENROL else MfaRequirement.NONE
    }
}

/** Remembers when each sign-in finished, for the admin user view. */
@Service
class SignInService(
    private val users: AdminUserRepository,
    private val clock: Clock,
) {
    fun completed(userId: UUID) {
        users.recordSignIn(userId, clock.instant())
    }
}
