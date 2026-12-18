package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.SessionInfo
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.NotFoundException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * The signed-in user's own sessions (D11): list them, end one, end all, end all others (G17). Works on the same store as the admin
 * operations; the caller has already been reduced to the account owner in person, so every call is scoped to
 * that one user id and another user's session id simply is not found.
 */
@Service
class OwnSessionService(
    private val sessions: UserSessions,
) {
    private val log = LoggerFactory.getLogger(OwnSessionService::class.java)

    fun list(userId: UUID): List<SessionInfo> = sessions.list(userId)

    fun revoke(
        userId: UUID,
        sessionId: String,
    ) {
        if (!sessions.revoke(userId, sessionId)) throw NotFoundException("session_not_found")
        log.info("session ended by its owner user={} session={}", userId, sessionId)
    }

    /** Ends every session including the current one; returns how many ended. Access tokens already issued live out their 10 minutes. */
    fun revokeAll(userId: UUID): Int {
        val ended = sessions.revokeAll(userId)
        log.info("all sessions ended by their owner user={} count={}", userId, ended)
        return ended
    }

    /** Ends every session but [currentId] (the caller's own, `sid`); returns the ids that ended. */
    fun revokeOthers(
        userId: UUID,
        currentId: String?,
    ): List<String> {
        if (currentId.isNullOrBlank()) throw ConflictException("session_required", "A signed-in session is required")
        val ended = sessions.revokeOthers(userId, currentId)
        log.info("other sessions ended by their owner user={} count={}", userId, ended.size)
        return ended
    }
}
