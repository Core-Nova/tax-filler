package bg.taxfiller.billing.client

import bg.taxfiller.billing.model.BearerTokenSource
import bg.taxfiller.security.WorkspaceMembership
import org.springframework.http.HttpHeaders
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * [WorkspaceMembership] from identity-service, the owner of membership: `GET /v1/workspaces/{id}` with the caller's own
 * token answers 200 only to a member of the workspace (anyone else, an unknown id, a delegated token that may not read
 * it: 404 or 403). Only a 200 counts; any other answer or an unreachable identity-service is "not a member" (fails
 * closed). A yes is remembered for [ttl] per workspace and person, so a removed member loses access within [ttl].
 */
class IdentityWorkspaceMembership(
    private val identityUrl: String,
    private val tokens: BearerTokenSource,
    private val clock: Clock,
    private val ttl: Duration,
) : WorkspaceMembership {
    private val http = RestClient.create()
    private val confirmed = ConcurrentHashMap<Pair<UUID, String>, Instant>()

    override fun isMember(
        workspaceId: UUID,
        personId: String,
    ): Boolean {
        val key = workspaceId to personId
        val now = clock.instant()
        if (confirmed[key]?.isAfter(now) == true) return true
        val token = tokens.current() ?: return false
        val member = asksIdentity(workspaceId, token)
        if (member) {
            if (confirmed.size > MAX_REMEMBERED) confirmed.entries.removeIf { !it.value.isAfter(now) }
            confirmed[key] = now.plus(ttl)
        }
        return member
    }

    private fun asksIdentity(
        workspaceId: UUID,
        token: String,
    ): Boolean =
        try {
            http
                .get()
                .uri("${identityUrl.trimEnd('/')}/v1/workspaces/{id}", workspaceId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer $token")
                .exchange { _, response -> response.statusCode.value() == OK }
        } catch (_: RestClientException) {
            false
        }

    private companion object {
        const val OK = 200
        const val MAX_REMEMBERED = 10_000
    }
}
