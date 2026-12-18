package bg.taxfiller.identity.config

import bg.taxfiller.identity.model.SessionInfo
import bg.taxfiller.identity.model.UserAgentSummary
import bg.taxfiller.identity.repository.AuthorizationSessionRepository
import bg.taxfiller.identity.service.UserSessions
import bg.taxfiller.messaging.TransactionRunner
import org.slf4j.LoggerFactory
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.server.authorization.OAuth2Authorization
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationService
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType
import org.springframework.web.context.request.RequestContextHolder
import org.springframework.web.context.request.ServletRequestAttributes
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** Where the device label of a new session comes from: the request being handled right now, if any. */
fun interface DeviceHints {
    fun current(): String?
}

/** The coarse "Browser on System" label of the current servlet request's User-Agent. */
class RequestDeviceHints : DeviceHints {
    override fun current(): String? {
        val request = (RequestContextHolder.getRequestAttributes() as? ServletRequestAttributes)?.request ?: return null
        return UserAgentSummary.summarize(request.getHeader("User-Agent"))
    }
}

/**
 * The authorization store in the database (Spring Authorization Server's JDBC service as [delegate]) plus what identity
 * adds to it, so that sessions and refresh tokens survive restarts and are the same on every replica:
 * the session index, so that people can list their signed-in clients and end them, one or all (D11), and the rotated
 * refresh tokens (their SHA-256 and expiry only), so that a rotated token being presented again ends the whole
 * authorization (D10, reuse detection), unless it was rotated only moments ago (grace window, a refresh race).
 * Access tokens already issued stay valid until they expire.
 */
class PersistentAuthorizationService(
    private val delegate: OAuth2AuthorizationService,
    private val sessions: AuthorizationSessionRepository,
    private val transactions: TransactionRunner,
    private val clock: Clock,
    private val reuseGrace: Duration = Duration.ofSeconds(10),
    private val deviceHints: DeviceHints = RequestDeviceHints(),
) : OAuth2AuthorizationService,
    UserSessions {
    private val log = LoggerFactory.getLogger(PersistentAuthorizationService::class.java)

    override fun save(authorization: OAuth2Authorization) {
        // a revoked refresh token (sign-out of the phone app, G10; a code redeemed twice) ends the session: nothing is kept
        if (authorization.refreshToken?.isInvalidated == true) return remove(authorization)
        transactions.inTransaction {
            retireRotatedToken(authorization)
            delegate.save(authorization)
            // the browser's User-Agent is only visible while the authorize endpoint creates the authorization; later saves keep it
            if (authorization.authorizationGrantType != AuthorizationGrantType.CLIENT_CREDENTIALS) {
                sessions.touch(authorization.id, clock.instant(), deviceHints.current())
            }
        }
    }

    override fun remove(authorization: OAuth2Authorization) {
        // the session row and the rotated tokens go with it (foreign keys)
        delegate.remove(authorization)
    }

    override fun findById(id: String): OAuth2Authorization? = delegate.findById(id)

    /**
     * A refresh token that was already rotated away finds nothing, which alone answers `invalid_grant`. Here it also
     * means the token was copied or replayed, so the whole authorization (every token of the session) is revoked,
     * unless the token was rotated only moments ago (grace window).
     */
    override fun findByToken(
        token: String,
        tokenType: OAuth2TokenType?,
    ): OAuth2Authorization? {
        val found = delegate.findByToken(token, tokenType)
        if (found == null && (tokenType == null || tokenType == OAuth2TokenType.REFRESH_TOKEN)) revokeFamilyOfRotatedToken(token)
        return found
    }

    override fun list(userId: UUID): List<SessionInfo> =
        sessions.findByPrincipal(userId.toString()).map { SessionInfo(it.authorizationId, it.createdAt, it.lastSeenAt, it.device) }

    override fun revoke(
        userId: UUID,
        sessionId: String,
    ): Boolean = sessions.deleteOwned(userId.toString(), sessionId)

    /** Ends every session of the person, and with them every identity browser session signed in until now (single sign-on). */
    override fun revokeAll(userId: UUID): Int =
        transactions.inTransaction {
            sessions.endBrowserSessions(userId, clock.instant())
            sessions.deleteAllOf(userId.toString())
        }

    /** Ends the person's other sessions; identity browser sessions that handed codes for them end with them (single sign-on). */
    override fun revokeOthers(
        userId: UUID,
        keep: String,
    ): List<String> = transactions.inTransaction { sessions.deleteOthersOf(userId.toString(), keep) }

    private fun retireRotatedToken(authorization: OAuth2Authorization) {
        val (before, expiresAt) = sessions.currentRefreshToken(authorization.id) ?: return
        if (before == authorization.refreshToken?.token?.tokenValue) return
        val now = clock.instant()
        sessions.retire(hash(before), authorization.id, now, expiresAt ?: now.plus(FALLBACK_LIFETIME))
    }

    private fun revokeFamilyOfRotatedToken(token: String) {
        val now = clock.instant()
        val reuse = sessions.findRetired(hash(token), now) ?: return
        // two callers presenting the same token together (a refresh race): refused, but the session lives
        if (now < reuse.retiredAt.plus(reuseGrace)) return
        sessions.deleteAuthorization(reuse.authorizationId)
        log.warn("refresh token reuse detected, session revoked session={}", reuse.authorizationId)
    }

    private fun hash(value: String): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray()).joinToString("") { "%02x".format(it) }

    private companion object {
        val FALLBACK_LIFETIME: Duration = Duration.ofDays(1)
    }
}
