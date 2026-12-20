package bg.taxfiller.identity

import org.springframework.transaction.support.TransactionSynchronizationManager
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

/** Captures the account-security notices (U06, U07) identity-service would have asked notification-service to send. */
class CapturingSecurityNotifier : bg.taxfiller.identity.service.SecurityNotifier {
    data class Sent(
        val kind: String,
        val userId: UUID,
        val email: String,
        val at: Instant,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    /** Per account, whether its last new-device notice was asked for inside a transaction (OP21: the outbox row joins it). */
    val newSignInInTransaction = ConcurrentHashMap<UUID, Boolean>()

    override fun passwordChanged(
        userId: UUID,
        email: String,
        at: Instant,
    ) {
        sent.add(Sent("password_changed", userId, email, at))
    }

    override fun newSignIn(
        userId: UUID,
        email: String,
        at: Instant,
    ) {
        newSignInInTransaction[userId] = TransactionSynchronizationManager.isActualTransactionActive()
        sent.add(Sent("new_sign_in", userId, email, at))
    }

    override fun twoFactorChanged(
        userId: UUID,
        email: String,
        at: Instant,
    ) {
        sent.add(Sent("two_factor_changed", userId, email, at))
    }

    override fun signInMethodChanged(
        userId: UUID,
        email: String,
        at: Instant,
        linked: Boolean,
    ) {
        sent.add(Sent(if (linked) "sign_in_method_linked" else "sign_in_method_unlinked", userId, email, at))
    }

    override fun emailChanged(
        userId: UUID,
        oldEmail: String,
        at: Instant,
    ) {
        sent.add(Sent("email_changed", userId, oldEmail, at))
    }

    fun of(
        userId: UUID,
        kind: String,
    ): List<Sent> = sent.filter { it.userId == userId && it.kind == kind }
}

/** Captures the confirmations of e-mail changes (G17a) identity-service would have asked notification-service to send. */
class CapturingEmailChangeNotifier : bg.taxfiller.identity.service.EmailChangeNotifier {
    data class Sent(
        val userId: UUID,
        val email: String,
        val link: String,
        val lastDay: java.time.LocalDate,
    )

    val sent = CopyOnWriteArrayList<Sent>()

    override fun requestConfirmation(
        userId: UUID,
        newEmail: String,
        link: String,
        lastDay: java.time.LocalDate,
    ) {
        sent.add(Sent(userId, newEmail, link, lastDay))
    }

    fun sentTo(email: String): List<Sent> = sent.filter { it.email == email }

    fun tokenFor(email: String): String = sentTo(email).last().link.substringAfter("emailChange=")
}
