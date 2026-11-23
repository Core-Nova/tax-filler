package bg.taxfiller.identity.config

import bg.taxfiller.identity.model.SessionInfo
import bg.taxfiller.identity.model.UserAgentSummary
import bg.taxfiller.identity.service.UserSessions
import org.slf4j.LoggerFactory
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.server.authorization.InMemoryOAuth2AuthorizationService
import org.springframework.security.oauth2.server.authorization.OAuth2Authorization
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationService
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType
import org.springframework.web.context.request.RequestContextHolder
import org.springframework.web.context.request.ServletRequestAttributes
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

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
 * The in-memory authorization store plus an index from user to authorization, so that people can list their
 * signed-in clients and end them, one or all (D11), and so that a rotated refresh token being presented again
 * ends the whole authorization (D10, refresh token reuse detection). Like the store itself it is lost on
 * restart; access tokens already issued stay valid until they expire.
 */
class TrackingAuthorizationService(
    private val clock: Clock,
    reuseGrace: Duration = Duration.ofSeconds(10),
    private val deviceHints: DeviceHints = RequestDeviceHints(),
) : OAuth2AuthorizationService,
    UserSessions {
    private class Seen(
        val createdAt: Instant,
        val lastSeen: Instant,
        val device: String?,
    )

    private val log = LoggerFactory.getLogger(TrackingAuthorizationService::class.java)
    private val store = InMemoryOAuth2AuthorizationService()
    private val byUser = ConcurrentHashMap<String, ConcurrentHashMap<String, Seen>>()
    private val retired = RetiredRefreshTokens(clock, reuseGrace)

    override fun save(authorization: OAuth2Authorization) {
        retireRotatedToken(authorization)
        store.save(authorization)
        if (authorization.authorizationGrantType == AuthorizationGrantType.CLIENT_CREDENTIALS) return
        val now = clock.instant()
        // the browser's User-Agent is only visible while the authorize endpoint creates the authorization; later saves keep it
        byUser
            .computeIfAbsent(authorization.principalName) { ConcurrentHashMap() }
            .compute(authorization.id) { _, old -> Seen(old?.createdAt ?: now, now, old?.device ?: deviceHints.current()) }
    }

    override fun remove(authorization: OAuth2Authorization) {
        store.remove(authorization)
        byUser[authorization.principalName]?.remove(authorization.id)
        retired.forget(authorization.id)
    }

    override fun findById(id: String): OAuth2Authorization? = store.findById(id)

    /**
     * A refresh token that was already rotated away finds nothing, which alone answers `invalid_grant`. Here it also
     * means the token was copied or replayed, so the whole authorization (every token of the session) is revoked, unless the token was rotated only moments ago (grace window).
     */
    override fun findByToken(
        token: String,
        tokenType: OAuth2TokenType?,
    ): OAuth2Authorization? {
        val found = store.findByToken(token, tokenType)
        if (found == null && (tokenType == null || tokenType == OAuth2TokenType.REFRESH_TOKEN)) revokeFamilyOfRotatedToken(token)
        return found
    }

    override fun list(userId: UUID): List<SessionInfo> =
        byUser[userId.toString()]
            .orEmpty()
            .mapNotNull { (id, seen) ->
                // an authorization still waiting for its token request is not a session yet
                store.findById(id)?.takeIf { it.accessToken != null }?.let { SessionInfo(id, seen.createdAt, seen.lastSeen, seen.device) }
            }.sortedBy { it.createdAt }

    override fun revoke(
        userId: UUID,
        sessionId: String,
    ): Boolean {
        byUser[userId.toString()]?.remove(sessionId) ?: return false
        retired.forget(sessionId)
        return store.findById(sessionId)?.also(store::remove) != null
    }

    override fun revokeAll(userId: UUID): Int {
        val ids = byUser.remove(userId.toString()).orEmpty().keys
        ids.forEach(retired::forget)
        return ids.count { id -> store.findById(id)?.also(store::remove) != null }
    }

    private fun retireRotatedToken(authorization: OAuth2Authorization) {
        val before = store.findById(authorization.id)?.refreshToken?.token ?: return
        if (before.tokenValue == authorization.refreshToken?.token?.tokenValue) return
        retired.retire(before.tokenValue, authorization.id, before.expiresAt ?: clock.instant().plus(FALLBACK_LIFETIME))
    }

    private fun revokeFamilyOfRotatedToken(token: String) {
        val reuse = retired.reuseOf(token) ?: return
        // two callers presenting the same token together (a refresh race): refused, but the session lives
        if (reuse.withinGrace) return
        val id = reuse.authorizationId
        val authorization = store.findById(id)
        if (authorization != null) {
            store.remove(authorization)
            byUser[authorization.principalName]?.remove(id)
        }
        retired.forget(id)
        log.warn("refresh token reuse detected, session revoked session={}", id)
    }

    private companion object {
        val FALLBACK_LIFETIME: Duration = Duration.ofDays(1)
    }
}
