package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.DeletableAccountEntity
import bg.taxfiller.identity.entity.ErasureConfirmationEntity
import bg.taxfiller.identity.model.EmailHashes
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** The account rows account deletion reads and erases, and the per-service erasure confirmations. */
@Repository
class AccountErasureRepository(
    private val jdbc: JdbcClient,
) {
    /** The account as deletion needs it, deleted or not; null when the id is unknown. */
    fun find(id: UUID): DeletableAccountEntity? =
        jdbc
            .sql("select id, email, password_hash, status, locked_until, deleted_at from app_user where id = ?")
            .param(id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** Locks the account for a while after too many wrong confirmations, like the sign-in form does. */
    fun recordFailedConfirmation(
        id: UUID,
        lockAfter: Int,
        lockFor: Duration,
    ) {
        jdbc
            .sql(
                """
                update app_user
                   set failed_logins = failed_logins + 1,
                       locked_until = case when failed_logins + 1 >= ? then now() + (? * interval '1 second') else locked_until end,
                       updated_at = now()
                 where id = ?
                """.trimIndent(),
            ).params(lockAfter, lockFor.seconds, id)
            .update()
    }

    /**
     * Turns the account into a tombstone: id and deletion time stay, the email becomes `deleted:<id>`, the
     * password hash an unusable value. False when it was already deleted (a concurrent request won).
     */
    fun markDeleted(
        id: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                update app_user
                   set status = 'deleted', email = 'deleted:' || id::text, password_hash = '!', email_verified = false,
                       failed_logins = 0, locked_until = null, last_sign_in_at = null, deleted_at = ?, updated_at = ?
                 where id = ? and status <> 'deleted'
                """.trimIndent(),
            ).params(Timestamp.from(at), Timestamp.from(at), id)
            .update() == 1

    /**
     * Removes everything that hangs off the account: links, consents, second factor, recovery codes, roles, linked outside
     * accounts, its own (solo) workspace with its members (AC03; a firm's workspace stays with the firm) and its own
     * taxpayer (AC01; ids only, its cases and documents go through the erasure confirmations of their services).
     */
    fun deleteDependents(id: UUID) {
        jdbc.sql("delete from taxpayer where kind = 'self' and owner_user_id = ?").param(id).update()
        jdbc.sql("delete from workspace where kind = 'solo' and created_by = ?").param(id).update()
        // V46: what the person accepted for themselves; an acceptance for a firm is the firm's contract and stays with it
        jdbc.sql("delete from legal_acceptance where accepted_by = ? and firm_id is null").param(id).update()
        DEPENDENT_TABLES.forEach { table -> jdbc.sql("delete from $table where user_id = ?").param(id).update() }
    }

    /** Stores a service's confirmation once; a repeat keeps the first time. */
    fun confirm(
        id: UUID,
        service: String,
        at: Instant,
    ) {
        jdbc
            .sql("insert into user_erasure (user_id, service, confirmed_at) values (?, ?, ?) on conflict do nothing")
            .params(id, service, Timestamp.from(at))
            .update()
    }

    fun confirmations(id: UUID): List<ErasureConfirmationEntity> =
        jdbc
            .sql("select service, confirmed_at from user_erasure where user_id = ? order by service")
            .param(id)
            .query { rs: ResultSet, _: Int -> confirmation(rs) }
            .list()

    private fun confirmation(rs: ResultSet) =
        ErasureConfirmationEntity(rs.getString("service"), rs.getTimestamp("confirmed_at").toInstant())

    private fun map(rs: ResultSet) =
        DeletableAccountEntity(
            id = rs.getObject("id", UUID::class.java),
            passwordHash = rs.getString("password_hash"),
            status = rs.getString("status"),
            lockedUntil = rs.getTimestamp("locked_until")?.toInstant(),
            deletedAt = rs.getTimestamp("deleted_at")?.toInstant(),
            emailHash = EmailHashes.of(rs.getString("email")),
        )

    companion object {
        /** Every table that holds rows of one account and goes with it; `AccountDeletionTest` checks no table with `user_id` is missing. */
        val DEPENDENT_TABLES =
            listOf(
                "one_time_token",
                "consent",
                "consent_record",
                "user_totp",
                "recovery_code",
                "role_assignment",
                "known_device",
                "external_identity",
                "account_reauthentication",
                "accountant_profile",
                "workspace_member",
                "email_change",
                "account_phone",
                "phone_verification",
                "legal_change_notice",
                "inactivity_warning",
                "signup_origin",
            )
    }
}
