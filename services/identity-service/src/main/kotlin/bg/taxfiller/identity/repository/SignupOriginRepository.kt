package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.SelfSignupVerified
import bg.taxfiller.identity.model.SignupOrigin
import bg.taxfiller.identity.model.SignupOriginRecord
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/**
 * Rows of `signup_origin` (AF56). The display name arrives and leaves sealed ([SignupOrigin.displayName] is sealed by the
 * caller and passed as `displayNameCipher`); nothing here is logged. Times come from the caller's clock.
 */
@Repository
class SignupOriginRepository(
    private val jdbc: JdbcClient,
) {
    /**
     * Keeps [origin] as the account's one origin waiting for verification: a new row, or the waiting one replaced (a
     * repeated sign-up from another page or version). The row keeps its id, so a link already mailed still verifies it.
     */
    fun saveWaiting(
        userId: UUID,
        origin: SignupOrigin,
        displayNameCipher: String?,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into signup_origin
                    (id, user_id, firm_id, page_version, slug, display_name_cipher, news_consent, created_at, updated_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?)
                on conflict (user_id) where verified_at is null do update
                   set firm_id = excluded.firm_id, page_version = excluded.page_version, slug = excluded.slug,
                       display_name_cipher = excluded.display_name_cipher, news_consent = excluded.news_consent,
                       updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(
                UUID.randomUUID(),
                userId,
                origin.firmId,
                origin.pageVersion,
                origin.slug,
                displayNameCipher,
                origin.newsConsent,
                pgTime(at),
                pgTime(at),
            ).update()
    }

    /** Whether identity knows the firm (an origin naming another is dropped). */
    fun firmExists(firmId: UUID): Boolean =
        jdbc
            .sql("select exists (select 1 from firm where id = ?)")
            .param(firmId)
            .query(Boolean::class.java)
            .single()

    /** A verified origin made at once (a signed-in join); returns its id. */
    fun insertVerified(
        userId: UUID,
        origin: SignupOrigin,
        at: Instant,
    ): UUID {
        val id = UUID.randomUUID()
        jdbc
            .sql(
                """
                insert into signup_origin
                    (id, user_id, firm_id, page_version, slug, news_consent, created_at, updated_at, verified_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(id, userId, origin.firmId, origin.pageVersion, origin.slug, origin.newsConsent, pgTime(at), pgTime(at), pgTime(at))
            .update()
        return id
    }

    /** Marks the account's waiting origin verified and returns what the event carries; null when none waits. */
    fun verifyWaiting(
        userId: UUID,
        at: Instant,
    ): SelfSignupVerified? =
        jdbc
            .sql(
                """
                update signup_origin set verified_at = ?, updated_at = ?
                 where user_id = ? and verified_at is null
                returning id, user_id, firm_id, page_version
                """.trimIndent(),
            ).params(pgTime(at), pgTime(at), userId)
            .query { rs: ResultSet, _: Int ->
                SelfSignupVerified(
                    signupId = rs.getObject("id", UUID::class.java),
                    userId = rs.getObject("user_id", UUID::class.java),
                    firmId = rs.getObject("firm_id", UUID::class.java),
                    pageVersion = rs.getInt("page_version"),
                )
            }.optional()
            .orElse(null)

    /** The newest verified origin of [userId] for [firmId] made after [since] and not taken up yet. */
    fun pendingSince(
        userId: UUID,
        firmId: UUID,
        since: Instant,
    ): UUID? =
        jdbc
            .sql(
                """
                select id from signup_origin
                 where user_id = ? and firm_id = ? and verified_at > ? and joined_at is null
                 order by verified_at desc limit 1
                """.trimIndent(),
            ).params(userId, firmId, pgTime(since))
            .query(UUID::class.java)
            .optional()
            .orElse(null)

    /** The verified origin [id] of a live account; null when unknown, waiting for verification or the account is deleted. */
    fun findVerified(id: UUID): SignupOriginRecord? =
        jdbc
            .sql(
                """
                select so.* from signup_origin so join app_user u on u.id = so.user_id
                 where so.id = ? and so.verified_at is not null and u.status <> 'deleted'
                """.trimIndent(),
            ).param(id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /**
     * practice-service's portal access [portalAccessId] for [userId] in [firmId] is active: every verified origin of that
     * account and firm not taken up yet is joined, and names the access. Returns how many.
     */
    fun markJoined(
        userId: UUID,
        firmId: UUID,
        portalAccessId: UUID,
        at: Instant,
    ): Int =
        jdbc
            .sql(
                """
                update signup_origin set joined_at = ?, portal_access_id = ?, updated_at = ?
                 where user_id = ? and firm_id = ? and verified_at is not null and joined_at is null
                """.trimIndent(),
            ).params(pgTime(at), portalAccessId, pgTime(at), userId, firmId)
            .update()

    /**
     * Drops the sealed name and the news tick of every verified sign-up not taken up whose read window ended (verified
     * before [verifiedBefore]); returns how many. The row stays (ids only), so a late access event still finds it.
     */
    fun forgetUnclaimed(
        verifiedBefore: Instant,
        at: Instant,
    ): Int =
        jdbc
            .sql(
                """
                update signup_origin set display_name_cipher = null, news_consent = false, updated_at = ?
                 where verified_at < ? and joined_at is null and (display_name_cipher is not null or news_consent)
                """.trimIndent(),
            ).params(pgTime(at), pgTime(verifiedBefore))
            .update()

    private fun map(rs: ResultSet): SignupOriginRecord =
        SignupOriginRecord(
            id = rs.getObject("id", UUID::class.java),
            userId = rs.getObject("user_id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            pageVersion = rs.getInt("page_version"),
            slug = rs.getString("slug"),
            displayNameCipher = rs.getString("display_name_cipher"),
            newsConsent = rs.getBoolean("news_consent"),
            verifiedAt = rs.pgInstant("verified_at"),
            joinedAt = rs.pgInstant("joined_at"),
        )
}
