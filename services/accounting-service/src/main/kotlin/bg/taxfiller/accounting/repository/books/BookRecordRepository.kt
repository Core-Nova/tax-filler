package bg.taxfiller.accounting.repository.books

import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.repository.EntityRecordStore
import bg.taxfiller.accounting.repository.Filter
import bg.taxfiller.accounting.repository.JdbcEntityRecordRepository
import bg.taxfiller.accounting.repository.Slice
import bg.taxfiller.accounting.repository.sql
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** One extra condition of a list: a clause over the alias `t` and the value it names; a null value leaves it out. */
data class Condition(
    val clause: String,
    val name: String,
    val value: Any?,
)

/** The records of the books whose own fields are one JSON column: accounts, bank movements, fixed assets. */
interface BookRecordStore : EntityRecordStore {
    fun list(
        viewer: Viewer,
        query: ListQuery,
        conditions: List<Condition>,
    ): Slice<EntityRecordRow>

    /** Every record of the entity that meets [conditions], in the order of the list. */
    fun ofEntity(
        firmId: UUID,
        entityId: UUID,
        conditions: List<Condition> = emptyList(),
    ): List<EntityRecordRow>
}

/** [table] and [order] are constants of the wiring, never input. */
open class JdbcBookRecordRepository(
    jdbc: JdbcClient,
    protected val table: String,
    private val order: String,
) : JdbcEntityRecordRepository(jdbc, table, order),
    BookRecordStore {
    override fun list(
        viewer: Viewer,
        query: ListQuery,
        conditions: List<Condition>,
    ): Slice<EntityRecordRow> = page(query, Filter(viewer).with(conditions))

    override fun ofEntity(
        firmId: UUID,
        entityId: UUID,
        conditions: List<Condition>,
    ): List<EntityRecordRow> {
        // the caller's right to the client was decided before: nothing is hidden here
        val filter = Filter(Viewer(firmId, "", seeRestricted = true)).add("t.entity_id = :entity", "entity", entityId).with(conditions)
        return jdbc
            .sql("select t.* from $table t where ${filter.where} order by $order")
            .params(filter.params)
            .query(::row)
            .list()
    }

    private fun Filter.with(conditions: List<Condition>): Filter =
        conditions.fold(this) { filter, one -> filter.add(one.clause, one.name, one.value) }

    override fun insertRow(row: EntityRecordRow) {
        jdbc
            .sql(
                "insert into $table (id, firm_id, client_id, entity_id, version, status, data, created_at, updated_at) " +
                    "values (?, ?, ?, ?, ?, ?, cast(? as jsonb), ?, ?)",
            ).params(
                row.id,
                row.firmId,
                row.clientId,
                row.entityId,
                row.version,
                row.status,
                row.data,
                row.createdAt.sql(),
                row.updatedAt.sql(),
            ).update()
    }
}
