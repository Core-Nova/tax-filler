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

/** An account's status and the last time every session of it was ended (browser_session_cutoff), if ever. */
data class BrowserSignInStateEntity(
    val status: String,
    val sessionsEndedAt: Instant?,
)
