package bg.taxfiller.accounting.repository

import bg.taxfiller.accounting.model.BookkeepingErasure
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.Optional
import java.util.UUID

/** How many records an entity's bookkeeping holds. */
data class ErasureCounts(
    val periods: Int,
    val entries: Int,
    val snapshots: Int,
    val corporateYears: Int,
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

    /** How much the double-entry books of the entity hold (TX24). */
    fun countJournal(
        firmId: UUID,
        entityId: UUID,
    ): BookkeepingErasure

    /**
     * The latest month (`YYYY-MM`) the entity has books for: a VAT month, an entry, a bank movement, a closed period, an
     * asset, or the last month of a company tax year.
     */
    fun lastMonth(
        firmId: UUID,
        entityId: UUID,
    ): String?

    fun countPayroll(
        firmId: UUID,
        entityId: UUID,
    ): PayrollCounts

    /** V48: the entities of a client group anything is kept of here, with or without a profile. */
    fun entitiesOf(
        firmId: UUID,
        clientId: UUID,
    ): List<UUID>

    /**
     * Removes the VAT months with their entries, imports, snapshots and files, the company tax years, the double-entry books
     * with everything in them, and the history of them all.
     */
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
                    "where s.firm_id = :firm and p.entity_id = :entity) as snapshots, " +
                    "(select count(*) from corporate_year where firm_id = :firm and entity_id = :entity) as years",
            ).param("firm", firmId)
            .param("entity", entityId)
            .query { rs, _ -> ErasureCounts(rs.getInt("periods"), rs.getInt("entries"), rs.getInt("snapshots"), rs.getInt("years")) }
            .single()

    override fun lastMonth(
        firmId: UUID,
        entityId: UUID,
    ): String? =
        jdbc
            .sql("select greatest($LAST_MONTHS) as last")
            .param("firm", firmId)
            .param("entity", entityId)
            .query { rs, _ -> Optional.ofNullable(rs.getString("last")) }
            .single()
            .orElse(null)

    override fun countJournal(
        firmId: UUID,
        entityId: UUID,
    ): BookkeepingErasure =
        jdbc
            .sql("select " + JOURNAL.joinToString { "(select count(*) from $it where firm_id = :firm and entity_id = :entity) as $it" })
            .param("firm", firmId)
            .param("entity", entityId)
            .query { rs, _ ->
                BookkeepingErasure(
                    accounts = rs.getInt("book_account"),
                    entries = rs.getInt("journal_entry"),
                    movements = rs.getInt("bank_movement"),
                    assets = rs.getInt("fixed_asset"),
                    periods = rs.getInt("book_month") + rs.getInt("book_year"),
                )
            }.single()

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

    override fun entitiesOf(
        firmId: UUID,
        clientId: UUID,
    ): List<UUID> =
        jdbc
            .sql(OF_CLIENT.joinToString(" union ") { "select entity_id from $it where firm_id = :firm and client_id = :client" })
            .param("firm", firmId)
            .param("client", clientId)
            .query(UUID::class.java)
            .list()

    override fun eraseBooks(
        firmId: UUID,
        entityId: UUID,
    ) {
        run(
            ofEntity(listOf("vat_period", "vat_entry", "corporate_year")) {
                "delete from record_activity where firm_id = :firm and record_id in ($it)"
            },
            firmId,
            entityId,
        )
        run("delete from vat_period where firm_id = :firm and entity_id = :entity", firmId, entityId)
        run("delete from corporate_year where firm_id = :firm and entity_id = :entity", firmId, entityId)
        eraseJournal(firmId, entityId)
    }

    /** Posted entries never change; the database lets them go only in a transaction that says it is an erasure. */
    private fun eraseJournal(
        firmId: UUID,
        entityId: UUID,
    ) {
        jdbc.sql("select set_config('app.erasure', 'on', true)").query(String::class.java).single()
        run(ofEntity(JOURNAL) { "delete from record_activity where firm_id = :firm and record_id in ($it)" }, firmId, entityId)
        run(
            ofEntity(listOf("bank_movement")) { "delete from sealed_content where firm_id = :firm and record_id in ($it)" },
            firmId,
            entityId,
        )
        (JOURNAL_PARTS + JOURNAL).forEach { run("delete from $it where firm_id = :firm and entity_id = :entity", firmId, entityId) }
        jdbc.sql("select set_config('app.erasure', '', true)").query(String::class.java).single()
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

        /** What hangs on the records of the double-entry books, then the records, each before what it refers to. */
        val JOURNAL_PARTS =
            listOf("bank_match", "item_settlement", "asset_depreciation", "journal_line", "posting_rule_override", "book_snapshot")
        val OF_CLIENT =
            listOf("accounting_profile", "vat_period", "corporate_year", "journal_entry", "book_account", "bank_movement", "fixed_asset") +
                listOf("book_month", "book_year") + PAYROLL
        val JOURNAL = listOf("journal_entry", "bank_movement", "fixed_asset", "book_account", "book_month", "book_year")

        val LAST_MONTHS =
            listOf(
                "vat_period" to "period",
                "journal_entry" to "left(entry_date, 7)",
                "bank_movement" to "left(booked_on, 7)",
                "fixed_asset" to "left(coalesce(data -> 'disposal' ->> 'on', data ->> 'acquiredOn'), 7)",
                "book_month" to "period",
                "book_year" to "period",
                "corporate_year" to "tax_year || '-12'",
            ).joinToString { (table, month) -> "(select max($month) from $table where firm_id = :firm and entity_id = :entity)" }
    }
}
