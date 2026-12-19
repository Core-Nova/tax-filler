package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.AccountPhoneEntity
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** The accounts' phone numbers (AF21, V26), sealed; this repository never sees a number in clear. */
@Repository
class PhoneNumberRepository(
    private val jdbc: JdbcClient,
) {
    fun find(userId: UUID): AccountPhoneEntity? =
        jdbc
            .sql("select user_id, phone_cipher, verified_at from account_phone where user_id = ?")
            .param(userId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** Sets the account's number to [phoneCipher], not verified (a new number, or the same one again). */
    fun replace(
        userId: UUID,
        phoneCipher: String,
        at: Instant,
    ) {
        jdbc
            .sql(
                """
                insert into account_phone (user_id, phone_cipher, verified_at, created_at, updated_at) values (?, ?, null, ?, ?)
                on conflict (user_id) do update set phone_cipher = excluded.phone_cipher, verified_at = null, updated_at = excluded.updated_at
                """.trimIndent(),
            ).params(userId, phoneCipher, utc(at), utc(at))
            .update()
    }

    /**
     * Marks the account's number verified; false when there is none. A change of number ends the open code first (same
     * transaction as the change), so a code can only verify the number it was sent to.
     */
    fun markVerified(
        userId: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("update account_phone set verified_at = ?, updated_at = ? where user_id = ?")
            .params(utc(at), utc(at), userId)
            .update() == 1

    /** Removes the number; false when there was none. */
    fun delete(userId: UUID): Boolean = jdbc.sql("delete from account_phone where user_id = ?").param(userId).update() == 1

    /** The sealed verified number of an active account; null for every other case, without saying which. */
    fun verifiedCipher(userId: UUID): String? =
        jdbc
            .sql(
                """
                select p.phone_cipher from account_phone p join app_user u on u.id = p.user_id
                 where p.user_id = ? and p.verified_at is not null and u.status = 'active'
                """.trimIndent(),
            ).param(userId)
            .query(String::class.java)
            .optional()
            .orElse(null)

    private fun map(rs: ResultSet) =
        AccountPhoneEntity(
            userId = rs.getObject("user_id", UUID::class.java),
            phoneCipher = rs.getString("phone_cipher"),
            verifiedAt = rs.getTimestamp("verified_at")?.toInstant(),
        )

    private fun utc(at: Instant): OffsetDateTime = OffsetDateTime.ofInstant(at, ZoneOffset.UTC)
}
