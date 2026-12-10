package bg.taxfiller.compliance.repository

import bg.taxfiller.compliance.entity.TrainingEntryRow
import bg.taxfiller.compliance.model.TrainingFilter
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Date
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.LocalDate
import java.util.UUID

/** The staff training log (`training_entry`). Every query filters by firm as well; row-level security is the second line. */
interface TrainingLogStore {
    fun insert(row: TrainingEntryRow)

    fun find(
        firmId: UUID,
        id: UUID,
    ): TrainingEntryRow?

    /** Newest training first; one row more than [limit], so the caller knows whether another page follows. */
    fun page(
        firmId: UUID,
        filter: TrainingFilter,
        offset: Int,
        limit: Int,
    ): List<TrainingEntryRow>

    fun delete(
        firmId: UUID,
        id: UUID,
    )
}

class JdbcTrainingLogRepository(
    private val jdbc: JdbcClient,
) : TrainingLogStore {
    override fun insert(row: TrainingEntryRow) {
        jdbc
            .sql(
                "insert into training_entry (id, firm_id, member_id, trained_on, topic, hours, provider, created_by, created_at) " +
                    "values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                row.id,
                row.firmId,
                row.memberId,
                Date.valueOf(row.trainedOn),
                row.topic,
                row.hours,
                row.provider,
                row.createdBy,
                Timestamp.from(row.createdAt),
            ).update()
    }

    override fun find(
        firmId: UUID,
        id: UUID,
    ): TrainingEntryRow? =
        jdbc
            .sql("select $COLUMNS from training_entry where firm_id = ? and id = ?")
            .params(firmId, id)
            .query(::row)
            .optional()
            .orElse(null)

    override fun page(
        firmId: UUID,
        filter: TrainingFilter,
        offset: Int,
        limit: Int,
    ): List<TrainingEntryRow> {
        val from = filter.year?.let { LocalDate.of(it, 1, 1) }
        return jdbc
            .sql(
                "select $COLUMNS from training_entry where firm_id = :firm " +
                    "and (cast(:member as uuid) is null or member_id = cast(:member as uuid)) " +
                    "and (cast(:from as date) is null or (trained_on >= cast(:from as date) and trained_on < cast(:until as date))) " +
                    "order by trained_on desc, created_at desc, id desc limit :limit offset :offset",
            ).param("firm", firmId)
            .param("member", filter.memberId)
            .param("from", from?.let(Date::valueOf))
            .param("until", from?.plusYears(1)?.let(Date::valueOf))
            .param("limit", limit + 1)
            .param("offset", offset)
            .query(::row)
            .list()
    }

    override fun delete(
        firmId: UUID,
        id: UUID,
    ) {
        jdbc.sql("delete from training_entry where firm_id = ? and id = ?").params(firmId, id).update()
    }

    private fun row(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") n: Int,
    ): TrainingEntryRow =
        TrainingEntryRow(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            memberId = rs.getObject("member_id", UUID::class.java),
            trainedOn = rs.getDate("trained_on").toLocalDate(),
            topic = rs.getString("topic"),
            hours = rs.getString("hours"),
            provider = rs.getString("provider"),
            createdBy = rs.getString("created_by"),
            createdAt = rs.getTimestamp("created_at").toInstant(),
        )

    private companion object {
        const val COLUMNS = "id, firm_id, member_id, trained_on, topic, hours, provider, created_by, created_at"
    }
}
