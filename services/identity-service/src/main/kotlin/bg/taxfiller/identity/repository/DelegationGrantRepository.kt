package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.identity.model.GrantStatus
import bg.taxfiller.identity.model.GrantTerms
import bg.taxfiller.identity.model.GranteeKind
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** PostgreSQL array literals of values the service validated (scopes, country codes, years: no commas, quotes or spaces). */
internal object PgArrays {
    fun text(values: Collection<String>): String = values.sorted().joinToString(",", "{", "}")

    fun ints(values: Collection<Int>): String = values.sorted().joinToString(",", "{", "}")

    fun readText(
        rs: ResultSet,
        column: String,
    ): Set<String> = (rs.getArray(column).array as Array<*>).filterIsInstance<String>().toSet()

    fun readInts(
        rs: ResultSet,
        column: String,
    ): Set<Int> = (rs.getArray(column).array as Array<*>).mapNotNull { (it as? Number)?.toInt() }.toSet()
}

internal fun pgTime(at: Instant): OffsetDateTime = OffsetDateTime.ofInstant(at, ZoneOffset.UTC)

internal fun ResultSet.pgInstant(column: String): Instant? = getObject(column, OffsetDateTime::class.java)?.toInstant()

/** Rows of `delegation_grant`. Times come from the caller's clock. */
@Repository
class DelegationGrantRepository(
    private val jdbc: JdbcClient,
) {
    fun insert(
        grant: DelegationGrant,
        invitationId: UUID?,
    ) {
        jdbc
            .sql(
                """
                insert into delegation_grant (id, client_user_id, accountant_user_id, scopes, tax_years, countries, expires_at,
                                              status, created_at, invitation_id, grantee_kind, firm_id)
                values (?, ?, ?, cast(? as text[]), cast(? as integer[]), cast(? as text[]), ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                grant.id,
                grant.clientUserId,
                grant.accountantUserId,
                PgArrays.text(grant.terms.scopes),
                PgArrays.ints(grant.terms.taxYears),
                PgArrays.text(grant.terms.countries),
                pgTime(grant.terms.expiresAt),
                grant.status.code,
                pgTime(grant.createdAt),
                invitationId,
                grant.granteeKind.code,
                grant.firmId,
            ).update()
    }

    /**
     * AF57: holds the client's grants to [firmId] until the transaction ends, so two requests at once cannot both find no
     * live grant and both make one (a transaction-scoped advisory lock on the pair; released at commit or rollback).
     */
    fun lockClientFirm(
        clientUserId: UUID,
        firmId: UUID,
    ) {
        jdbc
            .sql("select pg_advisory_xact_lock(hashtextextended(?, 0))")
            .param("firm-client-grant:$clientUserId:$firmId")
            .query { _, _ -> 0 }
            .list()
    }

    fun findById(id: UUID): DelegationGrant? =
        jdbc
            .sql("select * from delegation_grant where id = ?")
            .param(id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** Grants the client gave, newest first. */
    fun listGiven(clientUserId: UUID): List<DelegationGrant> =
        jdbc
            .sql("select * from delegation_grant where client_user_id = ? order by created_at desc")
            .param(clientUserId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** Grants the accountant holds, newest first. */
    fun listHeld(accountantUserId: UUID): List<DelegationGrant> =
        jdbc
            .sql("select * from delegation_grant where accountant_user_id = ? order by created_at desc")
            .param(accountantUserId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** Grants given to the firm (AX04), newest first. */
    fun listHeldByFirm(firmId: UUID): List<DelegationGrant> =
        jdbc
            .sql("select * from delegation_grant where firm_id = ? and grantee_kind = 'firm' order by created_at desc")
            .param(firmId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /**
     * Active grants where the user is either side (account deletion ends them): those the user gave, and those the user
     * holds as an accountant. A grant to a firm is the firm's: the member named in `accountant_user_id` (who accepted it,
     * or the partner named for a portal contact's grant, AF57) does not hold it, so it outlives that account.
     */
    fun listActiveOf(userId: UUID): List<DelegationGrant> =
        jdbc
            .sql(
                "select * from delegation_grant where status = 'active'" +
                    " and (client_user_id = ? or (grantee_kind = 'accountant' and accountant_user_id = ?))",
            ).params(userId, userId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** Ends an active grant; null when it was not active any more (someone else ended it first). Atomic. */
    fun revoke(
        id: UUID,
        at: Instant,
        by: UUID,
    ): DelegationGrant? =
        jdbc
            .sql(
                """
                update delegation_grant set status = 'revoked', revoked_at = ?, revoked_by = ?
                 where id = ? and status = 'active'
                returning *
                """.trimIndent(),
            ).params(pgTime(at), by, id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** Marks up to [limit] active grants whose end has come as expired and returns them. */
    fun expireDue(
        now: Instant,
        limit: Int,
    ): List<DelegationGrant> =
        jdbc
            .sql(
                """
                update delegation_grant set status = 'expired'
                 where id in (select id from delegation_grant where status = 'active' and expires_at <= ?
                               order by expires_at limit ? for update skip locked)
                returning *
                """.trimIndent(),
            ).params(pgTime(now), limit)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** Ids of grants that were ended before their planned end, while that end is still ahead: tokens may still carry them. */
    fun endedEarlyIds(now: Instant): Set<String> =
        jdbc
            .sql("select id from delegation_grant where status <> 'active' and expires_at > ?")
            .param(pgTime(now))
            .query(UUID::class.java)
            .list()
            .map { it.toString() }
            .toSet()

    private fun map(rs: ResultSet): DelegationGrant =
        DelegationGrant(
            id = rs.getObject("id", UUID::class.java),
            clientUserId = rs.getObject("client_user_id", UUID::class.java),
            accountantUserId = rs.getObject("accountant_user_id", UUID::class.java),
            terms =
                GrantTerms(
                    scopes = PgArrays.readText(rs, "scopes"),
                    taxYears = PgArrays.readInts(rs, "tax_years"),
                    countries = PgArrays.readText(rs, "countries"),
                    expiresAt = rs.pgInstant("expires_at")!!,
                ),
            status = GrantStatus.of(rs.getString("status")),
            createdAt = rs.pgInstant("created_at")!!,
            revokedAt = rs.pgInstant("revoked_at"),
            revokedBy = rs.getObject("revoked_by", UUID::class.java),
            granteeKind = GranteeKind.of(rs.getString("grantee_kind")),
            firmId = rs.getObject("firm_id", UUID::class.java),
        )
}
