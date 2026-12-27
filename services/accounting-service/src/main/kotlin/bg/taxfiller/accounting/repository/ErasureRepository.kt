package bg.taxfiller.accounting.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** How many records an entity's bookkeeping holds. */
data class ErasureCounts(
    val periods: Int,
    val entries: Int,
    val snapshots: Int,
)

/** How much payroll an entity has, and the latest month (`YYYY-MM`) of it: opened, paid to, or worked in. */
data class PayrollCounts(
    val people: Int,
    val runs: Int,
    val snapshots: Int,
    val lastMonth: String?,
) {
    val any: Boolean get() = people + runs > 0
}

/** Counts and removes everything this service holds of one entity, in the firm's transaction. */
interface ErasureStore {
    fun count(
        firmId: UUID,
        entityId: UUID,
    ): ErasureCounts

    /** The latest month (`YYYY-MM`) the entity has VAT books for. */
    fun lastMonth(
        firmId: UUID,
        entityId: UUID,
    ): String?

    fun countPayroll(
        firmId: UUID,
        entityId: UUID,
    ): PayrollCounts

    /** Removes the VAT months with their entries, imports, snapshots and files, and the history of them all. */
    fun eraseBooks(
        firmId: UUID,
        entityId: UUID,
    )

    /** Removes the people, contracts, absences, payments and payroll months, what is sealed for them and their history. */
    fun erasePayroll(
        firmId: UUID,
        entityId: UUID,
    )

    /** Removes the accounting profile and its history. */
    fun eraseProfile(
        firmId: UUID,
        profileId: UUID,
    )
}

class JdbcErasureRepository(
    private val jdbc: JdbcClient,
) : ErasureStore {
    override fun count(
        firmId: UUID,
        entityId: UUID,
    ): ErasureCounts =
        jdbc
            .sql(
                "select (select count(*) from vat_period where firm_id = :firm and entity_id = :entity) as periods, " +
                    "(select count(*) from vat_entry where firm_id = :firm and entity_id = :entity) as entries, " +
                    "(select count(*) from vat_snapshot s join vat_period p on p.id = s.period_id " +
                    "where s.firm_id = :firm and p.entity_id = :entity) as snapshots",
            ).param("firm", firmId)
            .param("entity", entityId)
            .query { rs, _ -> ErasureCounts(rs.getInt("periods"), rs.getInt("entries"), rs.getInt("snapshots")) }
            .single()

    override fun lastMonth(
        firmId: UUID,
        entityId: UUID,
    ): String? =
        jdbc
            .sql("select period from vat_period where firm_id = ? and entity_id = ? order by period desc limit 1")
            .params(firmId, entityId)
            .query(String::class.java)
            .optional()
            .orElse(null)

    override fun countPayroll(
        firmId: UUID,
        entityId: UUID,
    ): PayrollCounts =
        jdbc
            .sql(
                "select (select count(*) from payroll_person where firm_id = :firm and entity_id = :entity) as people, " +
                    "(select count(*) from payroll_run where firm_id = :firm and entity_id = :entity) as runs, " +
                    "(select count(*) from payroll_snapshot s join payroll_run r on r.id = s.run_id " +
                    "where s.firm_id = :firm and r.entity_id = :entity) as snapshots, " +
                    "greatest((select max(period) from payroll_run where firm_id = :firm and entity_id = :entity), " +
                    "(select max(left(coalesce(ended_on, started_on), 7)) from payroll_contract " +
                    "where firm_id = :firm and entity_id = :entity), " +
                    "(select max(left(paid_on, 7)) from payroll_civil_payment where firm_id = :firm and entity_id = :entity)) as last",
            ).param("firm", firmId)
            .param("entity", entityId)
            .query { rs, _ -> PayrollCounts(rs.getInt("people"), rs.getInt("runs"), rs.getInt("snapshots"), rs.getString("last")) }
            .single()

    override fun eraseBooks(
        firmId: UUID,
        entityId: UUID,
    ) {
        run(
            ofEntity(listOf("vat_period", "vat_entry")) {
                "delete from record_activity where firm_id = :firm and record_id in ($it)"
            },
            firmId,
            entityId,
        )
        run("delete from vat_period where firm_id = :firm and entity_id = :entity", firmId, entityId)
    }

    override fun erasePayroll(
        firmId: UUID,
        entityId: UUID,
    ) {
        run(ofEntity(PAYROLL) { "delete from record_activity where firm_id = :firm and record_id in ($it)" }, firmId, entityId)
        run(ofEntity(PAYROLL) { "delete from sealed_content where firm_id = :firm and record_id in ($it)" }, firmId, entityId)
        listOf("payroll_run_input", "payroll_snapshot").forEach { table ->
            val ids = "select t.id from $table t join payroll_run r on r.id = t.run_id where t.firm_id = :firm and r.entity_id = :entity"
            run("delete from sealed_content where firm_id = :firm and record_id in ($ids)", firmId, entityId)
        }
        PAYROLL.forEach { run("delete from $it where firm_id = :firm and entity_id = :entity", firmId, entityId) }
    }

    override fun eraseProfile(
        firmId: UUID,
        profileId: UUID,
    ) {
        jdbc.sql("delete from record_activity where firm_id = ? and record_id = ?").params(firmId, profileId).update()
        jdbc.sql("delete from accounting_profile where firm_id = ? and id = ?").params(firmId, profileId).update()
    }

    private fun ofEntity(
        tables: List<String>,
        statement: (String) -> String,
    ): String = statement(tables.joinToString(" union all ") { "select id from $it where firm_id = :firm and entity_id = :entity" })

    private fun run(
        statement: String,
        firmId: UUID,
        entityId: UUID,
    ) {
        jdbc
            .sql(statement)
            .param("firm", firmId)
            .param("entity", entityId)
            .update()
    }

    private companion object {
        /** The payroll records of an entity, each before what it refers to. */
        val PAYROLL = listOf("payroll_run", "payroll_absence", "payroll_civil_payment", "payroll_contract", "payroll_person")
    }
}
