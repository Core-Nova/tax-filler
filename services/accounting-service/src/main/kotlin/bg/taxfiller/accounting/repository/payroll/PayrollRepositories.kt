package bg.taxfiller.accounting.repository.payroll

import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.payroll.PayrollFilter
import bg.taxfiller.accounting.repository.EntityRecordStore
import bg.taxfiller.accounting.repository.Filter
import bg.taxfiller.accounting.repository.JdbcEntityRecordRepository
import bg.taxfiller.accounting.repository.Slice
import bg.taxfiller.accounting.repository.sql
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.YearMonth
import java.util.UUID

/** The people, contracts, absences and civil payments of client employers: one table each, the same shape. */
interface PayrollRecordStore : EntityRecordStore {
    fun list(
        viewer: Viewer,
        query: ListQuery,
        filter: PayrollFilter,
    ): Slice<EntityRecordRow>

    /** Every record of the entity that touches [month] (null: every record), in a fixed order. */
    fun ofEntity(
        firmId: UUID,
        entityId: UUID,
        month: YearMonth? = null,
    ): List<EntityRecordRow>

    fun ofIds(
        firmId: UUID,
        ids: Collection<UUID>,
    ): List<EntityRecordRow>

    /** Every record [filter] lets through, in a fixed order. */
    fun matching(
        firmId: UUID,
        filter: PayrollFilter,
    ): List<EntityRecordRow>

    fun counts(
        firmId: UUID,
        filter: PayrollFilter,
    ): Int
}

/**
 * How the lists of one payroll table are filtered: the clauses for a [person] and a [contract], and the columns (generated
 * from the JSON) a row holds from and to (null: still going on). Constants, never input.
 */
data class PayrollTable(
    val name: String,
    val order: String,
    val person: String? = null,
    val contract: String? = null,
    val from: String? = null,
    val to: String? = null,
)

object PayrollTables {
    private const val OF_PERSON = "t.person_id = :person"

    val PERSON = PayrollTable("payroll_person", "t.data ->> 'lastName', t.data ->> 'firstName', t.id")
    val CONTRACT = PayrollTable("payroll_contract", "t.started_on desc, t.id", person = OF_PERSON, from = "started_on", to = "ended_on")
    val ABSENCE =
        PayrollTable(
            "payroll_absence",
            "t.from_on desc, t.id",
            person = "t.contract_id in (select c.id from payroll_contract c where c.firm_id = t.firm_id and c.person_id = :person)",
            contract = "t.contract_id = :contract",
            from = "from_on",
            to = "to_on",
        )
    val CIVIL_PAYMENT = PayrollTable("payroll_civil_payment", "t.paid_on desc, t.id", person = OF_PERSON, from = "paid_on", to = "paid_on")
}

class JdbcPayrollRecordRepository(
    jdbc: JdbcClient,
    private val table: PayrollTable,
) : JdbcEntityRecordRepository(jdbc, table.name, table.order),
    PayrollRecordStore {
    override fun list(
        viewer: Viewer,
        query: ListQuery,
        filter: PayrollFilter,
    ): Slice<EntityRecordRow> = page(query, where(Filter(viewer), filter))

    override fun ofEntity(
        firmId: UUID,
        entityId: UUID,
        month: YearMonth?,
    ): List<EntityRecordRow> {
        val filter = where(all(firmId), PayrollFilter(month = month)).add("t.entity_id = :entity", "entity", entityId)
        return rows(filter)
    }

    override fun ofIds(
        firmId: UUID,
        ids: Collection<UUID>,
    ): List<EntityRecordRow> = if (ids.isEmpty()) emptyList() else rows(all(firmId).add("t.id in (:ids)", "ids", ids.toList()))

    override fun matching(
        firmId: UUID,
        filter: PayrollFilter,
    ): List<EntityRecordRow> = rows(where(all(firmId), filter))

    override fun counts(
        firmId: UUID,
        filter: PayrollFilter,
    ): Int {
        val where = where(all(firmId), filter)
        return jdbc
            .sql("select count(*) from ${table.name} t where ${where.where}")
            .params(where.params)
            .query(Int::class.java)
            .single()
    }

    /** Reads inside the service, where the caller's right to the client was already decided: nothing is hidden. */
    private fun all(firmId: UUID) = Filter(Viewer(firmId, "", seeRestricted = true))

    private fun rows(filter: Filter): List<EntityRecordRow> =
        jdbc
            .sql("select t.* from ${table.name} t where ${filter.where} order by ${table.order}")
            .params(filter.params)
            .query(::row)
            .list()

    private fun where(
        filter: Filter,
        by: PayrollFilter,
    ): Filter {
        table.person?.let { filter.add(it, "person", by.person) }
        table.contract?.let { filter.add(it, "contract", by.contract) }
        if (table.from != null) filter.add("t.${table.from} <= :monthEnd", "monthEnd", by.month?.atEndOfMonth()?.toString())
        if (table.to !=
            null
        ) {
            filter.add("(t.${table.to} is null or t.${table.to} >= :monthStart)", "monthStart", by.month?.atDay(1)?.toString())
        }
        return filter
    }

    override fun insertRow(row: EntityRecordRow) {
        jdbc
            .sql(
                "insert into ${table.name} (id, firm_id, client_id, entity_id, version, status, data, created_at, updated_at) " +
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
