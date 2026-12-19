package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.FirmInvitation
import bg.taxfiller.identity.model.InvitationStatus
import bg.taxfiller.identity.model.NewFirmInvitation
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/** Rows of `firm_invitation` (AX04). The code and the invited address are only ever handled as hashes here. */
@Repository
class FirmInvitationRepository(
    private val jdbc: JdbcClient,
) {
    fun insert(invitation: NewFirmInvitation) {
        jdbc
            .sql(
                """
                insert into firm_invitation (id, firm_id, email_hash, code_hash, roles, status, expires_at, created_by, created_at)
                values (?, ?, ?, ?, cast(? as text[]), 'open', ?, ?, ?)
                """.trimIndent(),
            ).params(
                invitation.id,
                invitation.firmId,
                invitation.emailHash,
                invitation.codeHash,
                PgArrays.text(invitation.roles),
                pgTime(invitation.expiresAt),
                invitation.createdBy,
                pgTime(invitation.createdAt),
            ).update()
    }

    fun findById(id: UUID): FirmInvitation? = one("select * from firm_invitation where id = ?", id)

    /** The invitation with this code hash, locked until the transaction ends so two accepts cannot both win. */
    fun findByCodeHashForUpdate(codeHash: String): FirmInvitation? =
        one("select * from firm_invitation where code_hash = ? for update", codeHash)

    /** The firm's invitations, newest first; at most [limit]. */
    fun listByFirm(
        firmId: UUID,
        limit: Int,
    ): List<FirmInvitation> =
        jdbc
            .sql("select * from firm_invitation where firm_id = ? order by created_at desc, id limit ?")
            .params(firmId, limit)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** Marks an open invitation accepted by [userId]; false when it was not open any more. */
    fun markAccepted(
        id: UUID,
        userId: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                """
                update firm_invitation set status = 'accepted', accepted_by = ?, accepted_at = ?, version = version + 1
                 where id = ? and status = 'open'
                """.trimIndent(),
            ).params(userId, pgTime(at), id)
            .update() == 1

    /** Cancels an open invitation; false when it was not open. */
    fun cancel(id: UUID): Boolean =
        jdbc
            .sql("update firm_invitation set status = 'cancelled', version = version + 1 where id = ? and status = 'open'")
            .param(id)
            .update() == 1

    /** Cancels every open invitation sent to the address with [emailHash]; returns how many. */
    fun cancelOpenTo(emailHash: String): Int =
        jdbc
            .sql("update firm_invitation set status = 'cancelled', version = version + 1 where email_hash = ? and status = 'open'")
            .param(emailHash)
            .update()

    private fun one(
        sql: String,
        param: Any,
    ): FirmInvitation? =
        jdbc
            .sql(sql)
            .param(param)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    private fun map(rs: ResultSet): FirmInvitation =
        FirmInvitation(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            emailHash = rs.getString("email_hash"),
            roles = PgArrays.readText(rs, "roles"),
            status = InvitationStatus.of(rs.getString("status")),
            expiresAt = rs.pgInstant("expires_at")!!,
            createdBy = rs.getObject("created_by", UUID::class.java),
            createdAt = rs.pgInstant("created_at")!!,
            acceptedBy = rs.getObject("accepted_by", UUID::class.java),
            acceptedAt = rs.pgInstant("accepted_at"),
            version = rs.getInt("version"),
        )
}
