package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.Taxpayer
import bg.taxfiller.identity.model.TaxpayerKind
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.util.UUID

/** The taxpayers (AC01, table `taxpayer`, V21). */
interface TaxpayerRepository {
    fun find(id: UUID): Taxpayer?

    /** The person's own taxpayer, created when missing (its id is [userId]); null for an unknown or deleted account. */
    fun ensureSelf(userId: UUID): Taxpayer?

    /** Removes the person's own taxpayer (account erasure); a managed taxpayer they claimed stays with its workspace. */
    fun deleteSelf(userId: UUID)
}

/**
 * [TaxpayerRepository] and the custody source of the custodian exchange (AC05) over the `taxpayer` table: a managed
 * taxpayer that is not archived and not claimed is in the custody of its workspace.
 */
class JdbcTaxpayerRepository(
    private val jdbc: JdbcClient,
) : TaxpayerRepository,
    CustodyRepository {
    override fun find(id: UUID): Taxpayer? =
        jdbc
            .sql("select * from taxpayer where id = ?")
            .param(id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    override fun ensureSelf(userId: UUID): Taxpayer? {
        jdbc
            .sql(
                """
                insert into taxpayer (id, kind, owner_user_id)
                select u.id, 'self', u.id from app_user u where u.id = ? and u.status <> 'deleted'
                on conflict do nothing
                """.trimIndent(),
            ).param(userId)
            .update()
        return find(userId)?.takeIf { it.kind == TaxpayerKind.SELF }
    }

    override fun deleteSelf(userId: UUID) {
        jdbc.sql("delete from taxpayer where kind = 'self' and owner_user_id = ?").param(userId).update()
    }

    override fun workspaceOf(taxpayerId: UUID): UUID? = find(taxpayerId)?.takeIf { it.inCustody }?.workspaceId

    private fun map(rs: ResultSet): Taxpayer =
        Taxpayer(
            id = rs.getObject("id", UUID::class.java),
            kind = TaxpayerKind.of(rs.getString("kind")),
            ownerUserId = rs.getObject("owner_user_id", UUID::class.java),
            workspaceId = rs.getObject("workspace_id", UUID::class.java),
            claimedBy = rs.getObject("claimed_by_user_id", UUID::class.java),
            createdAt = rs.pgInstant("created_at")!!,
            archivedAt = rs.pgInstant("archived_at"),
        )

    companion object {
        /** Run by [bg.taxfiller.identity.UserRepository] with every new account (parameter: the account id). */
        const val INSERT_SELF_SQL = "insert into taxpayer (id, kind, owner_user_id) values (?, 'self', ?) on conflict do nothing"
    }
}
