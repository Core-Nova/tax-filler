package bg.taxfiller.identity.service

import bg.taxfiller.identity.repository.AuthorizationSessionRepository
import org.springframework.stereotype.Service
import java.time.Instant
import java.util.UUID

/** Decides whether identity's browser session of a sign-in may still be used for new codes (single sign-on). */
interface BrowserSessionPolicy {
    /**
     * False when the account is gone, locked or deleted, when every session of it was ended after [signedInAt] (sign out
     * everywhere, deletion, an admin lock), or when any of [authorizationIds] (the sessions this browser session handed codes
     * for) has ended ("Sign out", a device signed out from the list, refresh token reuse).
     */
    fun usable(
        userId: UUID,
        signedInAt: Instant,
        authorizationIds: Set<String>,
    ): Boolean
}

@Service
class BrowserSessionService(
    private val sessions: AuthorizationSessionRepository,
) : BrowserSessionPolicy {
    override fun usable(
        userId: UUID,
        signedInAt: Instant,
        authorizationIds: Set<String>,
    ): Boolean {
        val state = sessions.browserSignInState(userId) ?: return false
        val ended = state.sessionsEndedAt
        return when {
            state.status in REFUSED_STATUSES -> false
            ended != null && signedInAt.isBefore(ended) -> false
            else -> authorizationIds.isEmpty() || sessions.countExisting(authorizationIds) == authorizationIds.size
        }
    }

    private companion object {
        val REFUSED_STATUSES = setOf("locked", "deleted")
    }
}
