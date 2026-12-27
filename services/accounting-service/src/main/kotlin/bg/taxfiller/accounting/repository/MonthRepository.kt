package bg.taxfiller.accounting.repository

import bg.taxfiller.accounting.entity.EntityRecordRow
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.YearMonth
import java.util.UUID

/** The months of one kind of work (VAT, payroll): one per client entity and month. */
interface MonthStore : EntityRecordStore {
    fun ofMonth(
        firmId: UUID,
        entityId: UUID,
        month: YearMonth,
    ): EntityRecordRow?

    /** Locks the month against a move while a record of it is written; writers of other records are not kept waiting. */
    fun share(
        firmId: UUID,
        id: UUID,
    ): EntityRecordRow?

    /** Every month of the entity, oldest first. */
    fun ofEntity(
        firmId: UUID,
        entityId: UUID,
    ): List<EntityRecordRow>
}

/** [table] is a constant of the wiring, never input. */
open class JdbcMonthRepository(
    jdbc: JdbcClient,
    private val table: String,
) : JdbcEntityRecordRepository(jdbc, table, "t.period desc, t.id"),
    MonthStore {
    override fun ofMonth(
        firmId: UUID,
        entityId: UUID,
        month: YearMonth,
    ): EntityRecordRow? = one("firm_id = ? and entity_id = ? and period = ?", firmId, entityId, month.toString())

    override fun share(
        firmId: UUID,
        id: UUID,
    ): EntityRecordRow? = one("firm_id = ? and id = ? for share", firmId, id)

    override fun ofEntity(
        firmId: UUID,
        entityId: UUID,
    ): List<EntityRecordRow> =
        jdbc
            .sql("select * from $table where firm_id = ? and entity_id = ? order by period")
            .params(firmId, entityId)
            .query(::row)
            .list()

    override fun insertRow(row: EntityRecordRow) {
        jdbc
            .sql(
                "insert into $table (id, firm_id, client_id, entity_id, period, version, status, data, created_at, updated_at) " +
                    "values (:id, :firm, :client, :entity, cast(:data as jsonb) ->> 'month', :version, :status, cast(:data as jsonb), :created, :updated)",
            ).param("id", row.id)
            .param("firm", row.firmId)
            .param("client", row.clientId)
            .param("entity", row.entityId)
            .param("version", row.version)
            .param("status", row.status)
            .param("data", row.data)
            .param("created", row.createdAt.sql())
            .param("updated", row.updatedAt.sql())
            .update()
    }
}
