package bg.taxfiller.accounting.repository

import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.records.DuplicateRecordException
import org.springframework.dao.DuplicateKeyException
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.util.UUID

/** Reads and writes one kind of record of a client entity; every call runs in the firm's transaction. */
interface EntityRecordStore {
    fun find(
        firmId: UUID,
        id: UUID,
    ): EntityRecordRow?

    /** The record, locked until the transaction ends. */
    fun lock(
        firmId: UUID,
        id: UUID,
    ): EntityRecordRow?

    /** `DuplicateRecordException` when the entity has such a record already. */
    fun insert(row: EntityRecordRow)

    fun update(row: EntityRecordRow)

    fun delete(
        firmId: UUID,
        id: UUID,
    )

    fun list(
        viewer: Viewer,
        query: ListQuery,
    ): Slice<EntityRecordRow>

    fun counts(
        viewer: Viewer,
        query: ListQuery,
    ): Map<String, Int>
}

/** What the tables of [EntityRecordStore] share; [table] and [order] are constants of the subclasses, never input. */
abstract class JdbcEntityRecordRepository(
    protected val jdbc: JdbcClient,
    private val table: String,
    private val order: String,
) : EntityRecordStore {
    override fun find(
        firmId: UUID,
        id: UUID,
    ): EntityRecordRow? = one("firm_id = ? and id = ?", firmId, id)

    override fun lock(
        firmId: UUID,
        id: UUID,
    ): EntityRecordRow? = one("firm_id = ? and id = ? for update", firmId, id)

    override fun insert(row: EntityRecordRow) {
        try {
            insertRow(row)
        } catch (e: DuplicateKeyException) {
            throw DuplicateRecordException().apply { initCause(e) }
        }
    }

    protected abstract fun insertRow(row: EntityRecordRow)

    override fun update(row: EntityRecordRow) {
        jdbc
            .sql("update $table set version = ?, status = ?, data = cast(? as jsonb), updated_at = ? where firm_id = ? and id = ?")
            .params(row.version, row.status, row.data, row.updatedAt.sql(), row.firmId, row.id)
            .update()
    }

    override fun delete(
        firmId: UUID,
        id: UUID,
    ) {
        jdbc.sql("delete from $table where firm_id = ? and id = ?").params(firmId, id).update()
    }

    override fun list(
        viewer: Viewer,
        query: ListQuery,
    ): Slice<EntityRecordRow> = page(query, Filter(viewer))

    /** One page of the records [filter] and the filters every list has let through. */
    protected fun page(
        query: ListQuery,
        filter: Filter,
    ): Slice<EntityRecordRow> {
        val all = filter.common(query).add("t.status = :status", "status", query.status)
        val offset = Cursors.offset(query.cursor)
        val rows =
            jdbc
                .sql("select t.* from $table t where ${all.where} order by $order limit :size offset :offset")
                .params(all.params + mapOf("size" to query.limit + 1, "offset" to offset))
                .query(::row)
                .list()
        return Slice.byOffset(rows, query.limit, offset)
    }

    override fun counts(
        viewer: Viewer,
        query: ListQuery,
    ): Map<String, Int> = jdbc.countByStatus(table, Filter(viewer).common(query))

    protected fun one(
        where: String,
        vararg values: Any,
    ): EntityRecordRow? =
        jdbc
            .sql("select * from $table where $where")
            .params(*values)
            .query(::row)
            .optional()
            .orElse(null)

    protected fun row(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") index: Int,
    ): EntityRecordRow =
        EntityRecordRow(
            rs.uuid("id"),
            rs.uuid("firm_id"),
            rs.uuid("client_id"),
            rs.uuid("entity_id"),
            rs.getInt("version"),
            rs.getString("status"),
            rs.getString("data"),
            rs.instant("created_at"),
            rs.instant("updated_at"),
        )
}
