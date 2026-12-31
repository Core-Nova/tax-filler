package bg.taxfiller.practice.repository

import bg.taxfiller.practice.model.ConsumerContract
import bg.taxfiller.practice.model.ConsumerFacts
import bg.taxfiller.practice.model.ConsumerHolds
import bg.taxfiller.practice.model.ConsumerInformation
import bg.taxfiller.practice.model.ConsumerWithdrawal
import bg.taxfiller.practice.model.EarlyStart
import bg.taxfiller.practice.model.LocalText
import bg.taxfiller.practice.model.SettledLine
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** `consumer_information` and `consumer_contract` (V44); in a transaction bound to the firm unless said. */
interface ConsumerContractStore {
    fun addInformation(information: ConsumerInformation)

    fun information(id: UUID): ConsumerInformation?

    fun add(contract: ConsumerContract)

    fun find(proposalId: UUID): ConsumerContract?

    /** The contract, locked for the rest of the transaction. */
    fun forUpdate(proposalId: UUID): ConsumerContract?

    fun markStarted(
        proposalId: UUID,
        at: Instant,
    )

    fun withdraw(
        proposalId: UUID,
        withdrawal: ConsumerWithdrawal,
    )

    /** The lines with what the firm says was done; [by] is the member. */
    fun settle(
        proposalId: UUID,
        lines: List<SettledLine>,
        at: Instant,
        by: String,
    )

    /** The firms with a contract that may start by [now]; no firm is bound, a policy opens exactly this. */
    fun firmsWithDueStarts(now: Instant): List<UUID>

    /** The proposals of the firm's contracts that may start by [now] and have not, the oldest first; of [clientId] only when given. */
    fun dueStarts(
        firmId: UUID,
        clientId: UUID?,
        now: Instant,
    ): List<UUID>
}

class JdbcConsumerContracts(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : ConsumerContractStore,
    ConsumerHolds {
    override fun addInformation(information: ConsumerInformation) {
        jdbc
            .sql(
                "insert into consumer_information (id, firm_id, proposal_id, version, text_bg, text_en, content_hash, facts, created_at) " +
                    "values (?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?)",
            ).params(
                information.id,
                information.firmId,
                information.proposalId,
                information.version,
                information.text.bg,
                information.text.en,
                information.hash,
                json.writeValueAsString(information.facts),
                Timestamp.from(information.createdAt),
            ).update()
    }

    override fun information(id: UUID): ConsumerInformation? =
        jdbc
            .sql(
                "select id, firm_id, proposal_id, version, text_bg, text_en, facts::text as facts, created_at " +
                    "from consumer_information where id = ?",
            ).param(id)
            .query { rs, _ ->
                ConsumerInformation(
                    rs.getObject("id", UUID::class.java),
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getObject("proposal_id", UUID::class.java),
                    rs.getString("version"),
                    LocalText(rs.getString("text_bg"), rs.getString("text_en")),
                    json.readValue(rs.getString("facts"), ConsumerFacts::class.java),
                    rs.getTimestamp("created_at").toInstant(),
                )
            }.optional()
            .orElse(null)

    override fun add(contract: ConsumerContract) {
        jdbc
            .sql(
                "insert into consumer_contract (proposal_id, firm_id, client_id, information_id, concluded_at, withdrawal_ends_at, " +
                    "request_version, acknowledgement_version, starts_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                contract.proposalId,
                contract.firmId,
                contract.clientId,
                contract.informationId,
                Timestamp.from(contract.concludedAt),
                Timestamp.from(contract.withdrawalEndsAt),
                contract.earlyStart?.requestVersion,
                contract.earlyStart?.acknowledgementVersion,
                Timestamp.from(contract.startsAt),
            ).update()
    }

    override fun find(proposalId: UUID): ConsumerContract? = one("$SELECT where proposal_id = ?", proposalId)

    override fun forUpdate(proposalId: UUID): ConsumerContract? = one("$SELECT where proposal_id = ? for update", proposalId)

    override fun markStarted(
        proposalId: UUID,
        at: Instant,
    ) {
        jdbc.sql("update consumer_contract set started_at = ? where proposal_id = ?").params(Timestamp.from(at), proposalId).update()
    }

    override fun withdraw(
        proposalId: UUID,
        withdrawal: ConsumerWithdrawal,
    ) {
        jdbc
            .sql(
                "update consumer_contract set withdrawn_at = ?, withdrawn_by = ?, statement_version = ?, consumer_name = ?, " +
                    "settlement = ?::jsonb, settled_at = ? where proposal_id = ? and withdrawn_at is null",
            ).params(
                Timestamp.from(withdrawal.receivedAt),
                withdrawal.by,
                withdrawal.statementVersion,
                withdrawal.consumerName,
                json.writeValueAsString(withdrawal.lines),
                withdrawal.settledAt?.let(Timestamp::from),
                proposalId,
            ).update()
    }

    override fun settle(
        proposalId: UUID,
        lines: List<SettledLine>,
        at: Instant,
        by: String,
    ) {
        jdbc
            .sql(
                "update consumer_contract set settlement = ?::jsonb, settled_at = ?, settled_by = ? " +
                    "where proposal_id = ? and settled_at is null",
            ).params(json.writeValueAsString(lines), Timestamp.from(at), by, proposalId)
            .update()
    }

    override fun firmsWithDueStarts(now: Instant): List<UUID> {
        jdbc
            .sql("select set_config('app.consumer_sweep', 'on', true)")
            .query(String::class.java)
            .single()
        return jdbc
            .sql("select distinct firm_id from consumer_contract where $WAITING and starts_at <= ?")
            .param(Timestamp.from(now))
            .query(UUID::class.java)
            .list()
    }

    override fun dueStarts(
        firmId: UUID,
        clientId: UUID?,
        now: Instant,
    ): List<UUID> =
        jdbc
            .sql(
                "select proposal_id from consumer_contract where firm_id = ? and $WAITING and starts_at <= ? " +
                    "and client_id = coalesce(?::uuid, client_id) order by starts_at, proposal_id",
            ).params(firmId, Timestamp.from(now), clientId)
            .query(UUID::class.java)
            .list()

    override fun held(
        firmId: UUID,
        entityId: UUID,
        serviceKey: String,
    ): Boolean =
        jdbc
            .sql(
                "select exists (select 1 from consumer_contract c join proposal p on p.id = c.proposal_id " +
                    "cross join lateral jsonb_array_elements(p.data -> 'lines') l where c.firm_id = ? " +
                    "and c.started_at is null and c.withdrawn_at is null and l ->> 'serviceKey' = ? " +
                    "and coalesce(l ->> 'entityId', p.data ->> 'entityId') = ?)",
            ).params(firmId, serviceKey, entityId.toString())
            .query(Boolean::class.java)
            .single()

    private fun one(
        sql: String,
        proposalId: UUID,
    ): ConsumerContract? =
        jdbc
            .sql(sql)
            .param(proposalId)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(null)

    private fun row(rs: ResultSet): ConsumerContract =
        ConsumerContract(
            proposalId = rs.getObject("proposal_id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            informationId = rs.getObject("information_id", UUID::class.java),
            concludedAt = rs.getTimestamp("concluded_at").toInstant(),
            withdrawalEndsAt = rs.getTimestamp("withdrawal_ends_at").toInstant(),
            earlyStart = rs.getString("request_version")?.let { EarlyStart(it, rs.getString("acknowledgement_version")) },
            startsAt = rs.getTimestamp("starts_at").toInstant(),
            startedAt = rs.getTimestamp("started_at")?.toInstant(),
            withdrawal = withdrawal(rs),
        )

    private fun withdrawal(rs: ResultSet): ConsumerWithdrawal? {
        val at = rs.getTimestamp("withdrawn_at")?.toInstant() ?: return null
        return ConsumerWithdrawal(
            at,
            rs.getString("withdrawn_by"),
            rs.getString("statement_version"),
            rs.getString("consumer_name"),
            json.readValue(rs.getString("settlement"), LINES),
            rs.getTimestamp("settled_at")?.toInstant(),
        )
    }

    private companion object {
        const val WAITING = "started_at is null and withdrawn_at is null"
        const val SELECT =
            "select proposal_id, firm_id, client_id, information_id, concluded_at, withdrawal_ends_at, request_version, " +
                "acknowledgement_version, starts_at, started_at, withdrawn_at, withdrawn_by, statement_version, consumer_name, " +
                "settlement::text as settlement, settled_at from consumer_contract"
        val LINES = object : TypeReference<List<SettledLine>>() {}
    }
}
