package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.DelegationInvitation
import bg.taxfiller.identity.model.GrantTerms
import bg.taxfiller.identity.model.InvitationStatus
import bg.taxfiller.identity.model.NewInvitation
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/** Rows of `delegation_invitation`. The code and the invited address are only ever handled as hashes here. */
@Repository
class DelegationInvitationRepository(
    private val jdbc: JdbcClient,
) {
    fun insert(invitation: NewInvitation) {
        jdbc
            .sql(
                """
                insert into delegation_invitation (id, client_user_id, accountant_email_hash, code_hash, scopes, tax_years,
                                                   countries, grant_expires_at, expires_at, status, created_at)
                values (?, ?, ?, ?, cast(? as text[]), cast(? as integer[]), cast(? as text[]), ?, ?, 'open', ?)
                """.trimIndent(),
            ).params(
                invitation.id,
                invitation.clientUserId,
                invitation.accountantEmailHash,
                invitation.codeHash,
                PgArrays.text(invitation.terms.scopes),
                PgArrays.ints(invitation.terms.taxYears),
                PgArrays.text(invitation.terms.countries),
                pgTime(invitation.terms.expiresAt),
                pgTime(invitation.expiresAt),
                pgTime(invitation.createdAt),
            ).update()
    }

    fun findById(id: UUID): DelegationInvitation? =
        jdbc
            .sql("select * from delegation_invitation where id = ?")
            .param(id)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** The invitation with this code hash, locked until the transaction ends so two accepts cannot both win. */
    fun findByCodeHashForUpdate(codeHash: String): DelegationInvitation? =
        jdbc
            .sql("select * from delegation_invitation where code_hash = ? for update")
            .param(codeHash)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** Open invitations of the client that have not run out at [now], newest first. */
    fun listOpen(
        clientUserId: UUID,
        now: Instant,
    ): List<DelegationInvitation> =
        jdbc
            .sql(
                "select * from delegation_invitation where client_user_id = ? and status = 'open' and expires_at > ? order by created_at desc",
            ).params(clientUserId, pgTime(now))
            .query { rs: ResultSet, _: Int -> map(rs) }
            .list()

    /** Marks an open invitation accepted (with the grant it led to); false when it was not open any more. */
    fun markAccepted(
        id: UUID,
        grantId: UUID,
        at: Instant,
    ): Boolean =
        jdbc
            .sql("update delegation_invitation set status = 'accepted', accepted_at = ?, grant_id = ? where id = ? and status = 'open'")
            .params(pgTime(at), grantId, id)
            .update() == 1

    /** Cancels an open invitation; false when it was not open. */
    fun cancel(id: UUID): Boolean =
        jdbc
            .sql("update delegation_invitation set status = 'cancelled' where id = ? and status = 'open'")
            .param(id)
            .update() == 1

    private fun map(rs: ResultSet): DelegationInvitation =
        DelegationInvitation(
            id = rs.getObject("id", UUID::class.java),
            clientUserId = rs.getObject("client_user_id", UUID::class.java),
            accountantEmailHash = rs.getString("accountant_email_hash"),
            terms =
                GrantTerms(
                    scopes = PgArrays.readText(rs, "scopes"),
                    taxYears = PgArrays.readInts(rs, "tax_years"),
                    countries = PgArrays.readText(rs, "countries"),
                    expiresAt = rs.pgInstant("grant_expires_at")!!,
                ),
            expiresAt = rs.pgInstant("expires_at")!!,
            status = InvitationStatus.of(rs.getString("status")),
            createdAt = rs.pgInstant("created_at")!!,
            grantId = rs.getObject("grant_id", UUID::class.java),
        )
}
