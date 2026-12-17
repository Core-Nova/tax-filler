package bg.taxfiller.filing.repository

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.entity.CaseHistoryRow
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.sql.Timestamp
import java.util.UUID

/** Appends to and reads the `case_history` of a case. Knows nothing about keys: the sealed columns pass through. */
@Repository
class CaseHistoryRepository(
    private val jdbc: JdbcClient,
) {
    /**
     * Appends [row] as the next entry of its case and returns the number it got. Mandatory transaction: an entry exists
     * only together with the change it describes. The case row is locked first, so two writers of one case take their
     * numbers one after the other and the numbers have no gaps.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    fun append(row: CaseHistoryRow): Int {
        jdbc
            .sql("select id from tax_case where id = ? for update")
            .param(row.caseId)
            .query(UUID::class.java)
            .single()
        val seq =
            jdbc
                .sql("select coalesce(max(seq), 0) + 1 from case_history where case_id = ?")
                .param(row.caseId)
                .query(Int::class.java)
                .single()
        jdbc
            .sql(
                """
                insert into case_history (id, case_id, seq, kind, subject, actor_id, case_version, occurred_at,
                                          old_enc, old_kid, new_enc, new_kid, actor_role)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """.trimIndent(),
            ).params(
                listOf(
                    row.id,
                    row.caseId,
                    seq,
                    row.kind,
                    row.subject,
                    row.actorId,
                    row.caseVersion,
                    Timestamp.from(row.occurredAt),
                    row.old?.payload,
                    row.old?.keyId,
                    row.new?.payload,
                    row.new?.keyId,
                    row.actorRole,
                ),
            ).update()
        return seq
    }

    /** The entries of the case in the order they happened. */
    fun forCase(caseId: UUID): List<CaseHistoryRow> =
        jdbc
            .sql(
                """
                select id, case_id, seq, kind, subject, actor_id, case_version, occurred_at, old_enc, old_kid, new_enc, new_kid,
                       actor_role
                  from case_history where case_id = ? order by seq
                """.trimIndent(),
            ).param(caseId)
            .query(::map)
            .list()

    private fun map(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = CaseHistoryRow(
        id = rs.getObject("id", UUID::class.java),
        caseId = rs.getObject("case_id", UUID::class.java),
        seq = rs.getInt("seq"),
        kind = rs.getString("kind"),
        subject = rs.getString("subject"),
        actorId = rs.getObject("actor_id", UUID::class.java),
        caseVersion = rs.getObject("case_version") as Int?,
        occurredAt = rs.getTimestamp("occurred_at").toInstant(),
        old = sealed(rs, "old"),
        new = sealed(rs, "new"),
        actorRole = rs.getString("actor_role"),
    )

    private fun sealed(
        rs: ResultSet,
        name: String,
    ): EncryptedValue? = rs.getString("${name}_enc")?.let { EncryptedValue(rs.getString("${name}_kid"), it) }
}
