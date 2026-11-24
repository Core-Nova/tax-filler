package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.AuthorizationSessionEntity
import bg.taxfiller.identity.entity.PurgeResult
import bg.taxfiller.identity.entity.RetiredRefreshTokenEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset

private fun utc(at: Instant): OffsetDateTime = OffsetDateTime.ofInstant(at, ZoneOffset.UTC)

private fun ResultSet.instant(column: String): Instant = requireNotNull(getObject(column, OffsetDateTime::class.java)).toInstant()

/**
 * The session index and the rotated refresh tokens next to Spring Authorization Server's own `oauth2_authorization`
 * table. Deleting an authorization deletes its session row and its retired tokens (foreign keys).
 */
@Repository
class AuthorizationSessionRepository(
    private val jdbc: JdbcClient,
) {
    /** Records a save of the authorization: the first one fixes creation time and device, later ones only move `last_seen_at`. */
    fun touch(
        authorizationId: String,
        at: Instant,
        device: String?,
    ) {
        jdbc
            .sql(
                """
                insert into authorization_session (authorization_id, created_at, last_seen_at, device) values (?, ?, ?, ?)
                on conflict (authorization_id) do update set last_seen_at = excluded.last_seen_at
                """.trimIndent(),
            ).params(authorizationId, utc(at), utc(at), device)
            .update()
    }

    /** Sessions of the person that finished the token request, oldest first. */
    fun findByPrincipal(principalName: String): List<AuthorizationSessionEntity> =
        jdbc
            .sql(
                """
                select s.* from authorization_session s join oauth2_authorization a on a.id = s.authorization_id
                 where a.principal_name = ? and a.access_token_value is not null
                 order by s.created_at, s.authorization_id
                """.trimIndent(),
            ).param(principalName)
            .query { rs, _ ->
                AuthorizationSessionEntity(
                    rs.getString("authorization_id"),
                    rs.instant("created_at"),
                    rs.instant("last_seen_at"),
                    rs.getString("device"),
                )
            }.list()

    /** Ends one session of the person; false when the person has no such session. */
    fun deleteOwned(
        principalName: String,
        authorizationId: String,
    ): Boolean =
        jdbc
            .sql(
                """
                delete from oauth2_authorization a using authorization_session s
                 where s.authorization_id = a.id and a.id = ? and a.principal_name = ?
                """.trimIndent(),
            ).params(authorizationId, principalName)
            .update() > 0

    /** Ends every session of the person; returns how many. */
    fun deleteAllOf(principalName: String): Int =
        jdbc
            .sql(
                """
                delete from oauth2_authorization a using authorization_session s
                 where s.authorization_id = a.id and a.principal_name = ?
                """.trimIndent(),
            ).param(principalName)
            .update()

    fun deleteAuthorization(authorizationId: String) {
        jdbc.sql("delete from oauth2_authorization where id = ?").param(authorizationId).update()
    }

    /** The refresh token the authorization holds right now (value and expiry), before a save replaces it. */
    fun currentRefreshToken(authorizationId: String): Pair<String, Instant?>? =
        jdbc
            .sql("select refresh_token_value, refresh_token_expires_at from oauth2_authorization where id = ?")
            .param(authorizationId)
            .query { rs, _ ->
                rs.getString("refresh_token_value")?.let { value ->
                    value to rs.getObject("refresh_token_expires_at", OffsetDateTime::class.java)?.toInstant()
                }
            }.list()
            .firstOrNull()

    fun retire(
        tokenHash: String,
        authorizationId: String,
        retiredAt: Instant,
        expiresAt: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into retired_refresh_token (token_hash, authorization_id, retired_at, expires_at) values (?, ?, ?, ?)
                on conflict (token_hash) do nothing
                """.trimIndent(),
            ).params(tokenHash, authorizationId, utc(retiredAt), utc(expiresAt))
            .update()
    }

    /** The rotated token with this hash, if it is still remembered at [now]. */
    fun findRetired(
        tokenHash: String,
        now: Instant,
    ): RetiredRefreshTokenEntity? =
        jdbc
            .sql("select authorization_id, retired_at, expires_at from retired_refresh_token where token_hash = ? and expires_at > ?")
            .params(tokenHash, utc(now))
            .query { rs, _ ->
                RetiredRefreshTokenEntity(rs.getString("authorization_id"), rs.instant("retired_at"), rs.instant("expires_at"))
            }.list()
            .firstOrNull()

    /**
     * Removes authorizations whose every token (code, access, id and refresh token) expired before [now], and
     * rotated tokens whose time is up. Authorizations without any expiry (nothing was ever issued) are left alone.
     */
    fun purgeExpired(now: Instant): PurgeResult {
        val authorizations =
            jdbc
                .sql(
                    """
                    delete from oauth2_authorization
                     where greatest(refresh_token_expires_at, access_token_expires_at, authorization_code_expires_at,
                                    oidc_id_token_expires_at, device_code_expires_at, user_code_expires_at) < ?
                    """.trimIndent(),
                ).param(utc(now))
                .update()
        val retired = jdbc.sql("delete from retired_refresh_token where expires_at <= ?").param(utc(now)).update()
        return PurgeResult(authorizations, retired)
    }
}
