package bg.taxfiller.filing.repository

import bg.taxfiller.filing.model.PortalAccessChange
import bg.taxfiller.filing.model.PortalContacts
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.Timestamp
import java.util.UUID

/** `portal_contact_access` (AF57): filing-service's copy of who is a portal contact of which client group. */
@Repository
class PortalContactRepository(
    private val jdbc: JdbcClient,
) : PortalContacts {
    /** Keeps [change] unless a newer event for the same portal access is already kept or its person was erased; true when it was written. */
    fun apply(change: PortalAccessChange): Boolean =
        jdbc
            .sql(
                """
                insert into portal_contact_access (portal_access_id, firm_id, client_id, account_id, active, occurred_at)
                select ?, ?, ?, ?::uuid, ?, ?::timestamptz where not exists (select 1 from erased_user where user_id = ?::uuid)
                on conflict (portal_access_id) do update
                    set firm_id = excluded.firm_id, client_id = excluded.client_id, account_id = excluded.account_id,
                        active = excluded.active, occurred_at = excluded.occurred_at
                    where portal_contact_access.occurred_at <= excluded.occurred_at
                """.trimIndent(),
            ).params(
                change.portalAccessId,
                change.firmId,
                change.clientId,
                change.accountId,
                change.active,
                Timestamp.from(change.occurredAt),
                change.accountId,
            ).update() == 1

    override fun isActiveContact(
        accountId: UUID,
        firmId: UUID,
        clientId: UUID,
    ): Boolean =
        jdbc
            .sql(
                """
                select exists (select 1 from portal_contact_access
                               where account_id = ? and firm_id = ? and client_id = ? and active)
                """.trimIndent(),
            ).params(accountId, firmId, clientId)
            .query(Boolean::class.java)
            .single()

    /** Erasure (I16): what filing-service kept of a deleted account's portal access. */
    fun forgetAccount(accountId: UUID): Int = jdbc.sql("delete from portal_contact_access where account_id = ?").param(accountId).update()
}
