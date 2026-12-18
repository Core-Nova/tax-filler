package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.ApprovalLinkEntity
import bg.taxfiller.identity.entity.NewApprovalLinkEntity
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/** The approval links of managed clients (AC07, table `approval_link`, V23). Tokens and codes only as hashes. */
interface ApprovalLinkRepository {
    fun insert(link: NewApprovalLinkEntity)

    /** Revokes every open link of [caseId] (a new one replaces them). */
    fun revokeOpenOfCase(caseId: UUID): Int

    /** The links of [taxpayerId], newest first (at most [limit]). */
    fun listOf(
        taxpayerId: UUID,
        limit: Int,
    ): List<ApprovalLinkEntity>

    /** The link [id], locked for the request that changes it (code, verification). */
    fun lock(id: UUID): ApprovalLinkEntity?

    fun storeCode(
        id: UUID,
        codeHash: String,
        expiresAt: Instant,
        sentAt: Instant,
    )

    /** Counts one wrong code; at [lockAfter] failures the link becomes `locked`. Returns the new failure count. */
    fun countFailure(
        id: UUID,
        lockAfter: Int,
    ): Int

    /** `open` to `used` in one statement: true for exactly one caller, however many race. */
    fun markUsed(
        id: UUID,
        at: Instant,
    ): Boolean
}

/** [ApprovalLinkRepository] on PostgreSQL. */
class JdbcApprovalLinkRepository(
    private val jdbc: JdbcClient,
) : ApprovalLinkRepository {
    override fun insert(link: NewApprovalLinkEntity) {
        jdbc
            .sql(
                """
                insert into approval_link (id, taxpayer_id, workspace_id, case_id, case_version, preparation_id, token_hash,
                                           status, expires_at, created_by, created_at)
                values (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)
                """.trimIndent(),
            ).params(
                link.id,
                link.taxpayerId,
                link.workspaceId,
                link.caseId,
                link.caseVersion,
                link.preparationId,
                link.tokenHash,
                pgTime(link.expiresAt),
                link.createdBy,
                pgTime(link.createdAt),
            ).update()
    }

    override fun revokeOpenOfCase(caseId: UUID): Int =
        jdbc
            .sql("update approval_link set status = 'revoked' where case_id = ? and status = 'open'")
            .param(caseId)
            .update()

    override fun listOf(
        taxpayerId: UUID,
        limit: Int,
    ): List<ApprovalLinkEntity> =
        jdbc
            .sql("$SELECT where taxpayer_id = ? order by created_at desc, id limit ?")
            .params(taxpayerId, limit)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    override fun lock(id: UUID): ApprovalLinkEntity? =
        jdbc
            .sql("$SELECT where id = ? for update")
            .param(id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    override fun storeCode(
        id: UUID,
        codeHash: String,
        expiresAt: Instant,
        sentAt: Instant,
    ) {
        jdbc
            .sql(
                """
                update approval_link set code_hash = ?, code_expires_at = ?, code_sent_at = ?, codes_sent = codes_sent + 1
                where id = ?
                """.trimIndent(),
            ).params(codeHash, pgTime(expiresAt), pgTime(sentAt), id)
            .update()
    }

    override fun countFailure(
        id: UUID,
        lockAfter: Int,
    ): Int =
        jdbc
            .sql(
                """
                update approval_link
                set code_failures = code_failures + 1,
                    status = case when code_failures + 1 >= ? and status = 'open' then 'locked' else status end
                where id = ?
                returning code_failures
                """.trimIndent(),
            ).params(lockAfter, id)
            .query(Int::class.java)
            .single()

    override fun markUsed(
        id: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("update approval_link set status = 'used', used_at = ?, code_hash = null where id = ? and status = 'open'")
            .params(pgTime(at), id)
            .update() == 1

    private fun map(rs: ResultSet): ApprovalLinkEntity =
        ApprovalLinkEntity(
            id = rs.getObject("id", UUID::class.java),
            taxpayerId = rs.getObject("taxpayer_id", UUID::class.java),
            workspaceId = rs.getObject("workspace_id", UUID::class.java),
            caseId = rs.getObject("case_id", UUID::class.java),
            caseVersion = rs.getInt("case_version"),
            preparationId = rs.getObject("preparation_id", UUID::class.java),
            tokenHash = rs.getString("token_hash"),
            status = rs.getString("status"),
            expiresAt = rs.pgInstant("expires_at")!!,
            createdAt = rs.pgInstant("created_at")!!,
            codeHash = rs.getString("code_hash"),
            codeExpiresAt = rs.pgInstant("code_expires_at"),
            codeSentAt = rs.pgInstant("code_sent_at"),
            codesSent = rs.getInt("codes_sent"),
            codeFailures = rs.getInt("code_failures"),
            usedAt = rs.pgInstant("used_at"),
        )

    private companion object {
        const val SELECT =
            "select id, taxpayer_id, workspace_id, case_id, case_version, preparation_id, token_hash, status, expires_at, " +
                "created_at, code_hash, code_expires_at, code_sent_at, codes_sent, code_failures, used_at from approval_link"
    }
}
