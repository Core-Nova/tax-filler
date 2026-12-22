package bg.taxfiller.practice.repository

import bg.taxfiller.practice.model.ConsentDecision
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** One handled sign-up: what it made (`joined`) or that it was turned away (`refused`, ids null). */
data class SelfSignupRow(
    val id: UUID,
    val firmId: UUID,
    val signupId: UUID,
    val accountId: UUID?,
    val clientId: UUID?,
    val leadId: UUID?,
    val contactId: UUID?,
    val portalAccessId: UUID?,
    val status: String,
    val createdAt: Instant,
) {
    companion object {
        const val JOINED = "joined"
        const val REFUSED = "refused"
    }
}

/** `self_signup`, the consumer's idempotency; in a transaction bound to the firm. */
interface SelfSignupStore {
    fun find(signupId: UUID): SelfSignupRow?

    /** Records the outcome; false when the sign-up was recorded already (a redelivery that overtook this one). */
    fun add(row: SelfSignupRow): Boolean
}

/** `contact_consent`: the contacts' decisions on the firm's news, newest last; in a transaction bound to the firm. */
interface ContactConsents {
    fun decide(
        firmId: UUID,
        contactId: UUID,
        decision: String,
        textVersion: String,
        at: Instant,
    )

    /** The last decision of each of [contactIds] that ever decided. */
    fun current(
        firmId: UUID,
        contactIds: Collection<UUID>,
    ): Map<UUID, ConsentDecision>
}

class JdbcSelfSignupStore(
    private val jdbc: JdbcClient,
) : SelfSignupStore,
    ContactConsents {
    override fun find(signupId: UUID): SelfSignupRow? =
        jdbc
            .sql(
                "select id, firm_id, signup_id, account_id, client_id, lead_id, contact_id, portal_access_id, status, created_at " +
                    "from self_signup where signup_id = ?",
            ).param(signupId)
            .query { rs, _ ->
                SelfSignupRow(
                    rs.getObject("id", UUID::class.java),
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getObject("signup_id", UUID::class.java),
                    rs.getObject("account_id", UUID::class.java),
                    rs.getObject("client_id", UUID::class.java),
                    rs.getObject("lead_id", UUID::class.java),
                    rs.getObject("contact_id", UUID::class.java),
                    rs.getObject("portal_access_id", UUID::class.java),
                    rs.getString("status"),
                    rs.getTimestamp("created_at").toInstant(),
                )
            }.optional()
            .orElse(null)

    override fun add(row: SelfSignupRow): Boolean =
        jdbc
            .sql(
                "insert into self_signup (id, firm_id, signup_id, account_id, client_id, lead_id, contact_id, portal_access_id, " +
                    "status, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict (signup_id) do nothing",
            ).params(
                row.id,
                row.firmId,
                row.signupId,
                row.accountId,
                row.clientId,
                row.leadId,
                row.contactId,
                row.portalAccessId,
                row.status,
                Timestamp.from(row.createdAt),
            ).update() == 1

    override fun decide(
        firmId: UUID,
        contactId: UUID,
        decision: String,
        textVersion: String,
        at: Instant,
    ) {
        jdbc
            .sql(
                "insert into contact_consent (id, firm_id, contact_id, purpose, decision, text_version, decided_at) " +
                    "values (?, ?, ?, 'firm_news', ?, ?, ?)",
            ).params(UUID.randomUUID(), firmId, contactId, decision, textVersion, Timestamp.from(at))
            .update()
    }

    override fun current(
        firmId: UUID,
        contactIds: Collection<UUID>,
    ): Map<UUID, ConsentDecision> {
        if (contactIds.isEmpty()) return emptyMap()
        return jdbc
            .sql(
                "select distinct on (contact_id) contact_id, decision, text_version, decided_at from contact_consent " +
                    "where firm_id = ? and purpose = 'firm_news' and contact_id = any(?) " +
                    "order by contact_id, decided_at desc, seq desc",
            ).params(firmId, contactIds.toTypedArray())
            .query { rs, _ ->
                rs.getObject("contact_id", UUID::class.java) to
                    ConsentDecision(rs.getString("decision"), rs.getString("text_version"), rs.getTimestamp("decided_at").toInstant())
            }.list()
            .toMap()
    }
}
