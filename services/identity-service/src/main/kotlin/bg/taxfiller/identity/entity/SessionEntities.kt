package bg.taxfiller.identity.entity

import java.time.Instant

/** One row of authorization_session: the bookkeeping behind "my signed-in devices". */
data class AuthorizationSessionEntity(
    val authorizationId: String,
    val createdAt: Instant,
    val lastSeenAt: Instant,
    val device: String?,
)

/** One row of retired_refresh_token (hash only): a refresh token that was rotated away. */
data class RetiredRefreshTokenEntity(
    val authorizationId: String,
    val retiredAt: Instant,
    val expiresAt: Instant,
)

/** What the purge job removed. */
data class PurgeResult(
    val authorizations: Int,
    val retiredTokens: Int,
)
