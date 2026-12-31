package bg.taxfiller.identity.repository

import bg.taxfiller.identity.model.CONTACT_ROLE
import bg.taxfiller.identity.model.ContactInvitation
import bg.taxfiller.identity.model.InvitationStatus
import bg.taxfiller.identity.model.MemberStatus
import bg.taxfiller.identity.model.MyFirm
import bg.taxfiller.identity.model.PortalContactState
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.time.Instant
import java.util.UUID

/** Rows of `contact_invitation`. The code and the invited address are only ever handled as hashes here. */
@Repository
class ContactInvitationRepository(
    private val jdbc: JdbcClient,
) {
    fun insert(
        invitation: ContactInvitation,
        codeHash: String,
    ) {
        jdbc
            .sql(
                """
                insert into contact_invitation
                    (id, firm_id, portal_access_id, email_hash, code_hash, status, expires_at, created_by, created_at)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                invitation.id,
                invitation.firmId,
                invitation.portalAccessId,
                invitation.emailHash,
                codeHash,
                invitation.status.code,
                pgTime(invitation.expiresAt),
                invitation.createdBy,
                pgTime(invitation.createdAt),
            ).update()
    }

    /** The invitation with this code hash, locked until the transaction ends so two accepts cannot both win. */
    fun findByCodeHashForUpdate(codeHash: String): ContactInvitation? =
        jdbc
            .sql("select * from contact_invitation where code_hash = ? for update")
            .param(codeHash)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    fun markAccepted(
        id: UUID,
        userId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("update contact_invitation set status = 'accepted', accepted_by = ?, accepted_at = ? where id = ? and status = 'open'")
            .params(userId, pgTime(at), id)
            .update()
    }

    /** Cancels the open invitations to [portalAccessId] made until [until]: a newer one replaces them, or the access ended. */
    fun cancelOpen(
        firmId: UUID,
        portalAccessId: UUID,
        until: Instant,
    ): Int =
        jdbc
            .sql(
                """
                update contact_invitation set status = 'cancelled'
                 where firm_id = ? and portal_access_id = ? and status = 'open' and created_at <= ?
                """.trimIndent(),
            ).params(firmId, portalAccessId, pgTime(until))
            .update()

    private fun map(rs: ResultSet): ContactInvitation =
        ContactInvitation(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            portalAccessId = rs.getObject("portal_access_id", UUID::class.java),
            emailHash = rs.getString("email_hash"),
            status = InvitationStatus.of(rs.getString("status")),
            expiresAt = rs.pgInstant("expires_at")!!,
            createdBy = rs.getObject("created_by", UUID::class.java),
            createdAt = rs.pgInstant("created_at")!!,
        )
}

/**
 * Rows of `portal_contact`, and the one question the token asks of them: is this account a contact of this firm now.
 * That takes an active access linked to the account, an invitation to that access the account accepted itself (or, AF56,
 * the account's own sign-up from the firm's page that the access was made for), and no
 * membership of the firm, active or ended (a member's token carries firm roles only, and the firm services refuse a
 * former member).
 */
@Repository
class PortalContactRepository(
    private val jdbc: JdbcClient,
) {
    /** The state kept for this access, locked until the transaction ends. */
    fun findForUpdate(
        firmId: UUID,
        portalAccessId: UUID,
    ): PortalContactState? =
        jdbc
            .sql("select * from portal_contact where firm_id = ? and portal_access_id = ? for update")
            .params(firmId, portalAccessId)
            .query { rs: ResultSet, _: Int -> map(rs) }
            .optional()
            .orElse(null)

    /** Keeps [state] unless a later one is known; false when it was older. */
    fun save(state: PortalContactState): Boolean =
        jdbc
            .sql(
                """
                insert into portal_contact (firm_id, portal_access_id, account_id, active, changed_at, client_id)
                values (?, ?, cast(? as uuid), ?, ?, cast(? as uuid))
                on conflict (firm_id, portal_access_id) do update
                   set account_id = excluded.account_id, active = excluded.active, changed_at = excluded.changed_at,
                       client_id = coalesce(excluded.client_id, portal_contact.client_id)
                 where portal_contact.changed_at <= excluded.changed_at
                """.trimIndent(),
            ).params(state.firmId, state.portalAccessId, state.accountId, state.active, pgTime(state.changedAt), state.clientId)
            .update() == 1

    fun isContact(
        userId: UUID,
        firmId: UUID,
    ): Boolean =
        jdbc
            .sql("select exists (select 1 $LIVE and pc.firm_id = ?)")
            .params(userId, firmId)
            .query(Boolean::class.java)
            .single()

    /** The firms the user is a portal contact of now, for the firm switcher. */
    fun firmsOf(userId: UUID): List<MyFirm> =
        jdbc
            .sql(
                """
                select f.id, f.name, (u.active_firm_id is not distinct from f.id) as active
                  from firm f join app_user u on u.id = ?
                 where f.id in (select pc.firm_id $LIVE)
                 order by f.name, f.id
                """.trimIndent(),
            ).params(userId, userId)
            .query { rs: ResultSet, _: Int ->
                MyFirm(
                    firmId = rs.getObject("id", UUID::class.java),
                    name = rs.getString("name"),
                    roles = setOf(CONTACT_ROLE),
                    status = MemberStatus.ACTIVE,
                    active = rs.getBoolean("active"),
                )
            }.list()

    private fun map(rs: ResultSet): PortalContactState =
        PortalContactState(
            firmId = rs.getObject("firm_id", UUID::class.java),
            portalAccessId = rs.getObject("portal_access_id", UUID::class.java),
            accountId = rs.getObject("account_id", UUID::class.java),
            active = rs.getBoolean("active"),
            changedAt = rs.pgInstant("changed_at")!!,
            clientId = rs.getObject("client_id", UUID::class.java),
        )

    private companion object {
        /**
         * The live portal accesses of one account (the only parameter): linked by an invitation the account accepted, or
         * (AF56) made for the account's own sign-up from the firm's page.
         */
        const val LIVE =
            "from portal_contact pc where pc.account_id = ? and pc.active" +
                " and (exists (select 1 from contact_invitation ci where ci.firm_id = pc.firm_id" +
                " and ci.portal_access_id = pc.portal_access_id and ci.status = 'accepted' and ci.accepted_by = pc.account_id)" +
                " or exists (select 1 from signup_origin so where so.firm_id = pc.firm_id" +
                " and so.portal_access_id = pc.portal_access_id and so.user_id = pc.account_id))" +
                " and not exists (select 1 from membership m where m.firm_id = pc.firm_id and m.user_id = pc.account_id)"
    }
}
