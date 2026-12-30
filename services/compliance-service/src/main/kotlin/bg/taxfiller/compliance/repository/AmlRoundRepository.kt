package bg.taxfiller.compliance.repository

import bg.taxfiller.compliance.entity.AmlRoundRow
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.util.UUID

/** The closed review rounds of AML files (`aml_round`): added and deleted, never changed; in the firm's transaction. */
interface RoundStore {
    fun add(row: AmlRoundRow)

    /** The rounds of one file, newest first. */
    fun of(
        firmId: UUID,
        fileId: UUID,
    ): List<AmlRoundRow>

    /** Every round of a file (the file is being deleted). */
    fun deleteFor(
        firmId: UUID,
        fileId: UUID,
    )
}

class JdbcAmlRoundRepository(
    private val jdbc: JdbcClient,
) : RoundStore {
    override fun add(row: AmlRoundRow) {
        jdbc
            .sql("insert into aml_round (id, firm_id, aml_file_id, round, closed_at, closed_by) values (?, ?, ?, ?, ?, ?)")
            .params(row.id, row.firmId, row.amlFileId, row.round, Timestamp.from(row.closedAt), row.closedBy)
            .update()
    }

    override fun of(
        firmId: UUID,
        fileId: UUID,
    ): List<AmlRoundRow> =
        jdbc
            .sql(
                "select id, firm_id, aml_file_id, round, closed_at, closed_by from aml_round " +
                    "where firm_id = ? and aml_file_id = ? order by round desc",
            ).params(firmId, fileId)
            .query { rs, _ ->
                AmlRoundRow(
                    rs.getObject("id", UUID::class.java),
                    rs.getObject("firm_id", UUID::class.java),
                    rs.getObject("aml_file_id", UUID::class.java),
                    rs.getInt("round"),
                    rs.getTimestamp("closed_at").toInstant(),
                    rs.getString("closed_by"),
                )
            }.list()

    override fun deleteFor(
        firmId: UUID,
        fileId: UUID,
    ) {
        jdbc.sql("delete from aml_round where firm_id = ? and aml_file_id = ?").params(firmId, fileId).update()
    }
}
