package bg.taxfiller.practice.repository

import bg.taxfiller.practice.model.FeeLetter
import bg.taxfiller.practice.model.FeeLetterLine
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** The fee-change letters of proposals (AF36); every call runs in a transaction bound to the firm. A sent letter is never written again. */
interface FeeLetterRepository {
    /** Writes the proposal's draft letter: rewrites the open one, else adds it. */
    fun saveDraft(letter: FeeLetter)

    fun deleteDraft(
        firmId: UUID,
        proposalId: UUID,
    )

    /** Marks the open letter of the proposal sent and returns it; null when there is none (nothing changes). */
    fun markSent(
        firmId: UUID,
        proposalId: UUID,
        at: Instant,
    ): FeeLetter?

    /** The newest letter of the proposal, draft or sent. */
    fun latestOf(
        firmId: UUID,
        proposalId: UUID,
    ): FeeLetter?

    /** The newest sent letter of the proposal. */
    fun latestSentOf(
        firmId: UUID,
        proposalId: UUID,
    ): FeeLetter?

    /** The sent letters of the client group, newest first. */
    fun sentOfClient(
        firmId: UUID,
        clientId: UUID,
    ): List<FeeLetter>
}

class JdbcFeeLetterRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : FeeLetterRepository {
    override fun saveDraft(letter: FeeLetter) {
        val rewritten =
            jdbc
                .sql(
                    "update proposal_fee_letter set lines = ?::jsonb, updated_at = ? where firm_id = ? and proposal_id = ? and status = 'draft'",
                ).params(json.writeValueAsString(letter.lines), Timestamp.from(letter.updatedAt), letter.firmId, letter.proposalId)
                .update()
        if (rewritten > 0) return
        jdbc
            .sql(
                "insert into proposal_fee_letter (id, firm_id, client_id, proposal_id, status, lines, created_at, updated_at) " +
                    "values (?, ?, ?, ?, 'draft', ?::jsonb, ?, ?)",
            ).params(
                letter.id,
                letter.firmId,
                letter.clientId,
                letter.proposalId,
                json.writeValueAsString(letter.lines),
                Timestamp.from(letter.createdAt),
                Timestamp.from(letter.updatedAt),
            ).update()
    }

    override fun deleteDraft(
        firmId: UUID,
        proposalId: UUID,
    ) {
        jdbc
            .sql("delete from proposal_fee_letter where firm_id = ? and proposal_id = ? and status = 'draft'")
            .params(firmId, proposalId)
            .update()
    }

    override fun markSent(
        firmId: UUID,
        proposalId: UUID,
        at: Instant,
    ): FeeLetter? =
        jdbc
            .sql(
                "update proposal_fee_letter set status = 'sent', sent_at = ?, updated_at = ? " +
                    "where firm_id = ? and proposal_id = ? and status = 'draft' returning $COLUMNS",
            ).params(Timestamp.from(at), Timestamp.from(at), firmId, proposalId)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(null)

    override fun latestOf(
        firmId: UUID,
        proposalId: UUID,
    ): FeeLetter? =
        jdbc
            .sql("select $COLUMNS from proposal_fee_letter where firm_id = ? and proposal_id = ? order by created_at desc, id limit 1")
            .params(firmId, proposalId)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(null)

    override fun latestSentOf(
        firmId: UUID,
        proposalId: UUID,
    ): FeeLetter? =
        jdbc
            .sql(
                "select $COLUMNS from proposal_fee_letter where firm_id = ? and proposal_id = ? and status = 'sent' " +
                    "order by sent_at desc, id limit 1",
            ).params(firmId, proposalId)
            .query { rs, _ -> row(rs) }
            .optional()
            .orElse(null)

    override fun sentOfClient(
        firmId: UUID,
        clientId: UUID,
    ): List<FeeLetter> =
        jdbc
            .sql(
                "select $COLUMNS from proposal_fee_letter where firm_id = ? and client_id = ? and status = 'sent' order by sent_at desc, id",
            ).params(firmId, clientId)
            .query { rs, _ -> row(rs) }
            .list()

    private fun row(rs: ResultSet): FeeLetter =
        FeeLetter(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            proposalId = rs.getObject("proposal_id", UUID::class.java),
            status = rs.getString("status"),
            lines = json.readValue(rs.getString("lines"), LINES),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            updatedAt = rs.getTimestamp("updated_at").toInstant(),
            sentAt = rs.getTimestamp("sent_at")?.toInstant(),
        )

    private companion object {
        const val COLUMNS = "id, firm_id, client_id, proposal_id, status, lines::text as lines, created_at, updated_at, sent_at"
        val LINES = object : TypeReference<List<FeeLetterLine>>() {}
    }
}
