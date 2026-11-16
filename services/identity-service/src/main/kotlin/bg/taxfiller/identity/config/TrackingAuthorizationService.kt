package bg.taxfiller.identity.config

import bg.taxfiller.identity.model.SessionInfo
import bg.taxfiller.identity.service.UserSessions
import org.springframework.security.oauth2.core.AuthorizationGrantType
import org.springframework.security.oauth2.server.authorization.InMemoryOAuth2AuthorizationService
import org.springframework.security.oauth2.server.authorization.OAuth2Authorization
import org.springframework.security.oauth2.server.authorization.OAuth2AuthorizationService
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType
import java.time.Clock
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * The in-memory authorization store plus an index from user to authorization, so that an admin can
 * list a user's signed-in clients and end them all. Like the store itself it is lost on restart
 * (persistent sessions are item D11); access tokens already issued stay valid until they expire.
 */
class TrackingAuthorizationService(
    private val clock: Clock,
) : OAuth2AuthorizationService,
    UserSessions {
    private class Seen(
        val createdAt: Instant,
        val lastSeen: Instant,
    )

    private val store = InMemoryOAuth2AuthorizationService()
    private val byUser = ConcurrentHashMap<String, ConcurrentHashMap<String, Seen>>()

    override fun save(authorization: OAuth2Authorization) {
        store.save(authorization)
        if (authorization.authorizationGrantType == AuthorizationGrantType.CLIENT_CREDENTIALS) return
        val now = clock.instant()
        byUser
            .computeIfAbsent(authorization.principalName) { ConcurrentHashMap() }
            .compute(authorization.id) { _, old -> Seen(old?.createdAt ?: now, now) }
    }

    override fun remove(authorization: OAuth2Authorization) {
        store.remove(authorization)
        byUser[authorization.principalName]?.remove(authorization.id)
    }

    override fun findById(id: String): OAuth2Authorization? = store.findById(id)

    override fun findByToken(
        token: String,
        tokenType: OAuth2TokenType?,
    ): OAuth2Authorization? = store.findByToken(token, tokenType)

    override fun list(userId: UUID): List<SessionInfo> =
        byUser[userId.toString()]
            .orEmpty()
            .mapNotNull { (id, seen) ->
                // an authorization still waiting for its token request is not a session yet
                store.findById(id)?.takeIf { it.accessToken != null }?.let { SessionInfo(id, seen.createdAt, seen.lastSeen) }
            }.sortedBy { it.createdAt }

    override fun revokeAll(userId: UUID): Int {
        val ids = byUser.remove(userId.toString()).orEmpty().keys
        return ids.count { id -> store.findById(id)?.also(store::remove) != null }
    }
}
