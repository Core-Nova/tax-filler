package bg.taxfiller.identity.repository

import bg.taxfiller.identity.entity.NewClientClaimEntity
import bg.taxfiller.identity.model.ClientClaim
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/** The claim links of managed clients (AC06, table `client_claim`, V22). Codes and addresses only as hashes. */
interface ClientClaimRepository {
    fun insert(claim: NewClientClaimEntity)

    /** Cancels every open link of [taxpayerId] (a new one replaces them; a claim ends them). */
    fun cancelOpen(taxpayerId: UUID)

    /** The open link with this code hash, locked so that one code makes one account; null when unknown or used. */
    fun lockOpen(codeHash: String): ClientClaim?

    fun markUsed(
        id: UUID,
        at: Instant,
    )
}

/** [ClientClaimRepository] on PostgreSQL. */
class JdbcClientClaimRepository(
    private val jdbc: JdbcClient,
) : ClientClaimRepository {
    override fun insert(claim: NewClientClaimEntity) {
        jdbc
            .sql(
                """
                insert into client_claim (id, taxpayer_id, email_hash, code_hash, status, expires_at, created_by, created_at)
                values (?, ?, ?, ?, 'open', ?, ?, ?)
                """.trimIndent(),
            ).params(
                claim.id,
                claim.taxpayerId,
                claim.emailHash,
                claim.codeHash,
                pgTime(claim.expiresAt),
                claim.createdBy,
                pgTime(claim.createdAt),
            ).update()
    }

    override fun cancelOpen(taxpayerId: UUID) {
        jdbc
            .sql("update client_claim set status = 'cancelled' where taxpayer_id = ? and status = 'open'")
            .param(taxpayerId)
            .update()
    }

    override fun lockOpen(codeHash: String): ClientClaim? =
        jdbc
            .sql("select id, taxpayer_id, email_hash, expires_at from client_claim where code_hash = ? and status = 'open' for update")
            .param(codeHash)
            .query { rs: ResultSet, _: Int ->
                ClientClaim(
                    id = rs.getObject("id", UUID::class.java),
                    taxpayerId = rs.getObject("taxpayer_id", UUID::class.java),
                    emailHash = rs.getString("email_hash"),
                    expiresAt = rs.pgInstant("expires_at")!!,
                )
            }.optional()
            .orElse(null)

    override fun markUsed(
        id: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("update client_claim set status = 'used', used_at = ? where id = ?")
            .params(pgTime(at), id)
            .update()
    }
}
