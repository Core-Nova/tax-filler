package bg.taxfiller.accounting.repository.payroll

import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.entity.RunInputRow
import bg.taxfiller.accounting.model.payroll.PackInfo
import bg.taxfiller.accounting.model.payroll.PayrollSnapshot
import bg.taxfiller.accounting.model.payroll.RunTotals
import bg.taxfiller.accounting.repository.JdbcMonthRepository
import bg.taxfiller.accounting.repository.MonthStore
import bg.taxfiller.accounting.repository.instant
import bg.taxfiller.accounting.repository.sql
import bg.taxfiller.accounting.repository.uuid
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.util.UUID

/** The payroll months: one per client employer and month. */
interface RunStore : MonthStore {
    /** Every month of the entity, held against a move while a record it is made from is written. */
    fun shareOfEntity(
        firmId: UUID,
        entityId: UUID,
    ): List<EntityRecordRow>
}

class JdbcRunRepository(
    jdbc: JdbcClient,
) : JdbcMonthRepository(jdbc, "payroll_run"),
    RunStore {
    override fun shareOfEntity(
        firmId: UUID,
        entityId: UUID,
    ): List<EntityRecordRow> =
        jdbc
            .sql("select * from payroll_run where firm_id = ? and entity_id = ? order by period for share")
            .params(firmId, entityId)
            .query(::row)
            .list()
}

/** What was entered for each contract of a month; the values are sealed apart, by [RunInputRow.id]. */
interface RunInputStore {
    fun ofRun(
        firmId: UUID,
        runId: UUID,
    ): List<RunInputRow>

    /** The rows of the contract in every month: they go with it when it is deleted. */
    fun ofContract(
        firmId: UUID,
        contractId: UUID,
    ): List<RunInputRow>

    /** The row of the contract in the month, made or at its next version. */
    fun touch(
        firmId: UUID,
        runId: UUID,
        contractId: UUID,
    ): RunInputRow
}

class JdbcRunInputRepository(
    private val jdbc: JdbcClient,
) : RunInputStore {
    override fun ofRun(
        firmId: UUID,
        runId: UUID,
    ): List<RunInputRow> =
        jdbc
            .sql("select id, contract_id, version from payroll_run_input where firm_id = ? and run_id = ? order by contract_id")
            .params(firmId, runId)
            .query { rs, _ -> row(rs) }
            .list()

    override fun ofContract(
        firmId: UUID,
        contractId: UUID,
    ): List<RunInputRow> =
        jdbc
            .sql("select id, contract_id, version from payroll_run_input where firm_id = ? and contract_id = ?")
            .params(firmId, contractId)
            .query { rs, _ -> row(rs) }
            .list()

    override fun touch(
        firmId: UUID,
        runId: UUID,
        contractId: UUID,
    ): RunInputRow =
        jdbc
            .sql(
                "insert into payroll_run_input (id, firm_id, run_id, contract_id, version) values (?, ?, ?, ?, 1) " +
                    "on conflict (firm_id, run_id, contract_id) do update set version = payroll_run_input.version + 1 " +
                    "returning id, contract_id, version",
            ).params(UUID.randomUUID(), firmId, runId, contractId)
            .query { rs, _ -> row(rs) }
            .single()

    private fun row(rs: ResultSet) = RunInputRow(rs.uuid("id"), rs.uuid("contract_id"), rs.getInt("version"))
}

/** What each payroll month was closed with, without the sealed result; written once and never changed. */
interface RunSnapshotStore {
    fun insert(
        firmId: UUID,
        snapshot: PayrollSnapshot,
    )

    /** Every close of the month, newest first. */
    fun ofRun(
        firmId: UUID,
        runId: UUID,
    ): List<PayrollSnapshot>
}

class JdbcRunSnapshotRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : RunSnapshotStore {
    override fun insert(
        firmId: UUID,
        snapshot: PayrollSnapshot,
    ) {
        jdbc
            .sql(
                "insert into payroll_snapshot (id, firm_id, run_id, revision, pack_version, pack_checksum, currency, totals, checksum, " +
                    "closed_at, closed_by) values (?, ?, ?, ?, ?, ?, ?, cast(? as jsonb), ?, ?, ?)",
            ).params(
                snapshot.id,
                firmId,
                snapshot.runId,
                snapshot.revision,
                snapshot.pack.packVersion,
                snapshot.pack.packChecksum,
                snapshot.pack.currency,
                json.writeValueAsString(snapshot.totals),
                snapshot.checksum,
                snapshot.closedAt.sql(),
                snapshot.closedBy,
            ).update()
    }

    override fun ofRun(
        firmId: UUID,
        runId: UUID,
    ): List<PayrollSnapshot> =
        jdbc
            .sql("select * from payroll_snapshot where firm_id = ? and run_id = ? order by revision desc")
            .params(firmId, runId)
            .query { rs, _ ->
                PayrollSnapshot(
                    id = rs.uuid("id"),
                    runId = rs.uuid("run_id"),
                    revision = rs.getInt("revision"),
                    pack = PackInfo(rs.getString("currency"), rs.getString("pack_version"), rs.getString("pack_checksum")),
                    totals = json.readValue(rs.getString("totals"), RunTotals::class.java),
                    checksum = rs.getString("checksum"),
                    closedAt = rs.instant("closed_at"),
                    closedBy = rs.getString("closed_by"),
                )
            }.list()
}
