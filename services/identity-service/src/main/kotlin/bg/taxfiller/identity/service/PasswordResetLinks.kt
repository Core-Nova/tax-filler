package bg.taxfiller.identity.service

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.PasswordResetNotifier
import bg.taxfiller.identity.UserRecord
import bg.taxfiller.identity.repository.PasswordResetRepository
import org.springframework.stereotype.Service
import java.time.Duration
import java.time.Instant

/** Stores a reset token (ending the older ones) and asks for the email that carries the link to the web app's reset page. */
@Service
class PasswordResetLinks(
    private val resets: PasswordResetRepository,
    private val notifier: PasswordResetNotifier,
    private val props: IdentityProperties,
) {
    fun issue(
        user: UserRecord,
        tokenAndHash: Pair<String, String>,
        now: Instant,
    ) {
        resets.invalidateOpen(user.id, now)
        resets.save(tokenAndHash.second, user.id, now, now.plus(Duration.ofMinutes(props.passwordReset.tokenMinutes)))
        notifier.requestReset(user.id, user.email, "${props.publicBaseUrl}/reset-password?token=${tokenAndHash.first}")
    }
}
