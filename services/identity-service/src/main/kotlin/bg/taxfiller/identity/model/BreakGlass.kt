package bg.taxfiller.identity.model

import java.time.Instant
import java.util.UUID

/** Where a break-glass session stands (PV13). A pending request not decided within the approval window lapses. */
enum class BreakGlassStatus(
    val code: String,
) {
    PENDING("pending"),
    APPROVED("approved"),
    REJECTED("rejected"),
    OPENED("opened"),
    ENDED("ended"),
    ;

    companion object {
        fun of(code: String): BreakGlassStatus = entries.first { it.code == code }
    }
}

/** Why support needs the data: a closed list, so no free text (and no personal data) is stored. */
enum class BreakGlassReason(
    val code: String,
) {
    USER_REQUEST("user_request"),
    INCIDENT("incident"),
    DATA_CORRECTION("data_correction"),
    LEGAL_REQUEST("legal_request"),
    ;

    companion object {
        fun of(code: String): BreakGlassReason? = entries.firstOrNull { it.code == code }
    }
}

/**
 * One break-glass request and what became of it. [expiresAt] is set when the token is opened, [endedAt] when the
 * requester ended the session early.
 */
data class BreakGlassSession(
    val id: UUID,
    val ticket: String,
    val reason: BreakGlassReason,
    val requestedBy: UUID,
    val targetUser: UUID,
    val status: BreakGlassStatus,
    val decidedBy: UUID?,
    val createdAt: Instant,
    val decidedAt: Instant?,
    val openedAt: Instant?,
    val expiresAt: Instant?,
    val endedAt: Instant? = null,
)

/** A request as the support member files it. */
data class NewBreakGlassRequest(
    val ticket: String,
    val reason: BreakGlassReason,
    val targetUser: UUID,
)

/** The issued read-only token and when it stops working. */
data class BreakGlassToken(
    val accessToken: String,
    val expiresAt: Instant,
)
