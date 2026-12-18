package bg.taxfiller.practice.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Date
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** What the client typed and confirmed when accepting, and the version of the text it applied to. */
data class AcceptanceRow(
    val firmId: UUID,
    val proposalId: UUID,
    val signerId: String,
    val signerName: String,
    val contentHash: String,
    val ipHash: String?,
    val acceptedAt: Instant,
)

/** A proposal out for signature, as the sweep sees it. [sentAt] and [validUntil] come from its data. */
data class OutProposal(
    val id: UUID,
    val clientId: UUID,
    val sentAt: Instant?,
    val validUntil: LocalDate?,
)

/** An active engagement whose term ends soon: the facts a renewal line copies. Amount as the decimal string stored. */
data class TermEnding(
    val id: UUID,
    val clientId: UUID,
    val entityId: String,
    val serviceKey: String,
    val to: LocalDate,
    val amount: String,
    val currency: String,
    val feeUnit: String?,
)

/** The acceptance record, the reminder slots and the renewals made (AF32); every query runs in a transaction bound to the firm unless said. */
interface ProposalFlow {
    fun addAcceptance(row: AcceptanceRow)

    fun acceptanceOf(proposalId: UUID): AcceptanceRow?

    /** The firms with a proposal out for signature; no firm is bound, a policy opens exactly this. */
    fun firmsWithOpenProposals(): List<UUID>

    fun openProposals(firmId: UUID): List<OutProposal>

    /** The highest reminder slot already announced for the proposal (0 when none). */
    fun lastSlot(proposalId: UUID): Int

    /** Records the slot; false when it was already recorded. */
    fun markSlot(
        firmId: UUID,
        proposalId: UUID,
        slot: Int,
        at: Instant,
    ): Boolean

    /** The firms with an active engagement whose term ends on or before [until]; no firm is bound. */
    fun firmsWithTermEndingBy(until: LocalDate): List<UUID>

    fun termsEndingBy(
        firmId: UUID,
        until: LocalDate,
    ): List<TermEnding>

    fun renewalMade(
        engagementId: UUID,
        termEnd: LocalDate,
    ): Boolean

    fun addRenewal(
        firmId: UUID,
        engagementId: UUID,
        termEnd: LocalDate,
        proposalId: UUID,
        at: Instant,
    )

    /** Account ids of the client group's active portal contacts (they sign and get the reminders). */
    fun portalAccounts(
        firmId: UUID,
        clientId: UUID,
    ): List<String>

    /** The lead of the client group's assignment, or null. */
    fun leadOf(
        firmId: UUID,
        clientId: UUID,
    ): String?
}

class JdbcProposalFlow(
    private val jdbc: JdbcClient,
) : ProposalFlow {
    override fun addAcceptance(row: AcceptanceRow) {
        jdbc
            .sql(
                "insert into proposal_acceptance " +
                    "(firm_id, proposal_id, signer_id, signer_name, consent, content_hash, ip_hash, accepted_at) " +
                    "values (?, ?, ?, ?, true, ?, ?, ?)",
            ).params(row.firmId, row.proposalId, row.signerId, row.signerName, row.contentHash, row.ipHash, Timestamp.from(row.acceptedAt))
            .update()
    }

    override fun acceptanceOf(proposalId: UUID): AcceptanceRow? =
        jdbc
            .sql(
                "select firm_id, proposal_id, signer_id, signer_name, content_hash, ip_hash, accepted_at from proposal_acceptance where proposal_id = ?",
            ).param(proposalId)
            .query { rs, _ ->
                AcceptanceRow(
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getObject("proposal_id", UUID::class.java),
                    rs.getString("signer_id"),
                    rs.getString("signer_name"),
                    rs.getString("content_hash"),
                    rs.getString("ip_hash"),
                    rs.getTimestamp("accepted_at").toInstant(),
                )
            }.optional()
            .orElse(null)

    override fun firmsWithOpenProposals(): List<UUID> {
        sweepOn()
        return jdbc
            .sql("select distinct firm_id from proposal where status in ('sent','viewed')")
            .query(UUID::class.java)
            .list()
    }

    override fun openProposals(firmId: UUID): List<OutProposal> =
        jdbc
            .sql(
                "select id, client_id, data ->> 'sentAt' as sent_at, data ->> 'validUntil' as valid_until " +
                    "from proposal where firm_id = ? and status in ('sent','viewed') order by created_at, id",
            ).param(firmId)
            .query { rs, _ ->
                OutProposal(
                    rs.getObject("id", UUID::class.java),
                    rs.getObject("client_id", UUID::class.java),
                    rs.getString("sent_at")?.let(Instant::parse),
                    rs.getString("valid_until")?.let(LocalDate::parse),
                )
            }.list()

    override fun lastSlot(proposalId: UUID): Int =
        jdbc
            .sql("select coalesce(max(slot), 0) from proposal_reminder where proposal_id = ?")
            .param(proposalId)
            .query(Int::class.java)
            .single()

    override fun markSlot(
        firmId: UUID,
        proposalId: UUID,
        slot: Int,
        at: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into proposal_reminder (id, firm_id, proposal_id, slot, sent_at) values (?, ?, ?, ?, ?) " +
                    "on conflict (proposal_id, slot) do nothing",
            ).params(UUID.randomUUID(), firmId, proposalId, slot, Timestamp.from(at))
            .update() == 1

    override fun firmsWithTermEndingBy(until: LocalDate): List<UUID> {
        sweepOn()
        return jdbc
            .sql("select distinct firm_id from engagement where status = 'active' and data ->> 'to' <= ?")
            .param(until.toString())
            .query(UUID::class.java)
            .list()
    }

    override fun termsEndingBy(
        firmId: UUID,
        until: LocalDate,
    ): List<TermEnding> =
        jdbc
            .sql(
                "select id, client_id, data ->> 'entityId' as entity_id, data ->> 'serviceKey' as service_key, " +
                    "data ->> 'to' as term_end, " +
                    "data -> 'fee' ->> 'amount' as amount, data -> 'fee' ->> 'currency' as currency, data ->> 'feeUnit' as fee_unit " +
                    "from engagement where firm_id = ? and status = 'active' and data ->> 'to' <= ? order by client_id, data ->> 'to', id",
            ).params(firmId, until.toString())
            .query { rs, _ ->
                TermEnding(
                    rs.getObject("id", UUID::class.java),
                    rs.getObject("client_id", UUID::class.java),
                    rs.getString("entity_id"),
                    rs.getString("service_key"),
                    LocalDate.parse(rs.getString("term_end")),
                    rs.getString("amount"),
                    rs.getString("currency"),
                    rs.getString("fee_unit"),
                )
            }.list()

    override fun renewalMade(
        engagementId: UUID,
        termEnd: LocalDate,
    ): Boolean =
        jdbc
            .sql("select count(*) from proposal_renewal where engagement_id = ? and term_end = ?")
            .params(engagementId, Date.valueOf(termEnd))
            .query(Int::class.java)
            .single() > 0

    override fun addRenewal(
        firmId: UUID,
        engagementId: UUID,
        termEnd: LocalDate,
        proposalId: UUID,
        at: Instant,
    ) {
        jdbc
            .sql("insert into proposal_renewal (id, firm_id, engagement_id, term_end, proposal_id, created_at) values (?, ?, ?, ?, ?, ?)")
            .params(UUID.randomUUID(), firmId, engagementId, Date.valueOf(termEnd), proposalId, Timestamp.from(at))
            .update()
    }

    override fun portalAccounts(
        firmId: UUID,
        clientId: UUID,
    ): List<String> =
        jdbc
            .sql(
                "select distinct data ->> 'accountId' from client_portal_access " +
                    "where firm_id = ? and client_id = ? and status = 'active' and data ->> 'accountId' is not null",
            ).params(firmId, clientId)
            .query(String::class.java)
            .list()

    override fun leadOf(
        firmId: UUID,
        clientId: UUID,
    ): String? =
        jdbc
            .sql("select data ->> 'leadId' from assignment where firm_id = ? and client_id = ?")
            .params(firmId, clientId)
            .query(String::class.java)
            .optional()
            .orElse(null)

    private fun sweepOn() {
        jdbc
            .sql("select set_config('app.proposal_sweep', 'on', true)")
            .query(String::class.java)
            .single()
    }
}
