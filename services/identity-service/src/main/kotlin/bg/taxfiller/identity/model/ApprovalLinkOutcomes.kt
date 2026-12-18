package bg.taxfiller.identity.model

import java.time.Instant

/** The answer to "send me the code". */
sealed interface ApprovalCodeOutcome {
    data class Sent(
        val expiresAt: Instant,
    ) : ApprovalCodeOutcome

    /** One code a minute: wait [retryAfterSeconds]. */
    data class TooSoon(
        val retryAfterSeconds: Long,
    ) : ApprovalCodeOutcome

    /** Every code of the link went out; the accountant sends a new link. */
    data object LimitReached : ApprovalCodeOutcome
}

/** The answer to the code. A wrong one is counted (and committed) before the answer goes out. */
sealed interface ApprovalVerifyOutcome {
    data class Verified(
        val token: ApprovalToken,
    ) : ApprovalVerifyOutcome

    data class WrongCode(
        val attemptsLeft: Int,
    ) : ApprovalVerifyOutcome

    data object CodeExpired : ApprovalVerifyOutcome

    /** The last wrong code locked the link. */
    data object Locked : ApprovalVerifyOutcome
}
