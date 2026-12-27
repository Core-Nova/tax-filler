package bg.taxfiller.accounting.repository.vat

import bg.taxfiller.accounting.model.vat.ComputedReturn
import bg.taxfiller.accounting.model.vat.ReturnFile
import bg.taxfiller.accounting.model.vat.Snapshot
import bg.taxfiller.accounting.model.vat.SnapshotFile
import bg.taxfiller.accounting.repository.instant
import bg.taxfiller.accounting.repository.sql
import bg.taxfiller.accounting.repository.uuid
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.ResultSet
import java.util.UUID

/** What each month was closed with; a snapshot is written once and never changed. */
interface SnapshotStore {
    fun insert(
        firmId: UUID,
        snapshot: Snapshot,
        files: List<ReturnFile>,
    )

    /** Every close of the month, newest first. */
    fun ofPeriod(
        firmId: UUID,
        periodId: UUID,
    ): List<Snapshot>

    fun find(
        firmId: UUID,
        periodId: UUID,
        revision: Int,
    ): Snapshot?

    fun latest(
        firmId: UUID,
        periodId: UUID,
    ): Snapshot?

    /** One file with its bytes. */
    fun file(
        firmId: UUID,
        snapshotId: UUID,
        name: String,
    ): ReturnFile?
}

class JdbcSnapshotRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : SnapshotStore {
    override fun insert(
        firmId: UUID,
        snapshot: Snapshot,
        files: List<ReturnFile>,
    ) {
        jdbc
            .sql(
                "insert into vat_snapshot (id, firm_id, period_id, revision, pack_version, pack_checksum, currency, carried_after, " +
                    "result, checksum, closed_at, closed_by) values (?, ?, ?, ?, ?, ?, ?, ?, cast(? as jsonb), ?, ?, ?)",
            ).params(
                snapshot.id,
                firmId,
                snapshot.periodId,
                snapshot.revision,
                snapshot.packVersion,
                snapshot.packChecksum,
                snapshot.currency,
                snapshot.result.outcome.carriedAfter,
                json.writeValueAsString(snapshot.result),
                snapshot.checksum,
                snapshot.closedAt.sql(),
                snapshot.closedBy,
            ).update()
        files.forEach { file ->
            jdbc
                .sql("insert into vat_snapshot_file (firm_id, snapshot_id, name, records, sha256, content) values (?, ?, ?, ?, ?, ?)")
                .params(firmId, snapshot.id, file.name, file.records, file.sha256, file.content)
                .update()
        }
    }

    override fun ofPeriod(
        firmId: UUID,
        periodId: UUID,
    ): List<Snapshot> =
        jdbc
            .sql("select * from vat_snapshot where firm_id = ? and period_id = ? order by revision desc")
            .params(firmId, periodId)
            .query { rs, _ -> snapshot(rs) }
            .list()
            .map { it.copy(files = files(firmId, it.id)) }

    override fun find(
        firmId: UUID,
        periodId: UUID,
        revision: Int,
    ): Snapshot? =
        jdbc
            .sql("select * from vat_snapshot where firm_id = ? and period_id = ? and revision = ?")
            .params(firmId, periodId, revision)
            .query { rs, _ -> snapshot(rs) }
            .optional()
            .map { it.copy(files = files(firmId, it.id)) }
            .orElse(null)

    override fun latest(
        firmId: UUID,
        periodId: UUID,
    ): Snapshot? =
        jdbc
            .sql("select * from vat_snapshot where firm_id = ? and period_id = ? order by revision desc limit 1")
            .params(firmId, periodId)
            .query { rs, _ -> snapshot(rs) }
            .optional()
            .map { it.copy(files = files(firmId, it.id)) }
            .orElse(null)

    override fun file(
        firmId: UUID,
        snapshotId: UUID,
        name: String,
    ): ReturnFile? =
        jdbc
            .sql("select name, records, sha256, content from vat_snapshot_file where firm_id = ? and snapshot_id = ? and name = ?")
            .params(firmId, snapshotId, name)
            .query { rs, _ -> ReturnFile(rs.getString("name"), rs.getInt("records"), rs.getString("sha256"), rs.getBytes("content")) }
            .optional()
            .orElse(null)

    private fun files(
        firmId: UUID,
        snapshotId: UUID,
    ): List<SnapshotFile> =
        jdbc
            .sql("select name, records, sha256 from vat_snapshot_file where firm_id = ? and snapshot_id = ? order by name")
            .params(firmId, snapshotId)
            .query { rs, _ -> SnapshotFile(rs.getString("name"), rs.getInt("records"), rs.getString("sha256")) }
            .list()

    private fun snapshot(rs: ResultSet): Snapshot =
        Snapshot(
            id = rs.uuid("id"),
            periodId = rs.uuid("period_id"),
            revision = rs.getInt("revision"),
            packVersion = rs.getString("pack_version"),
            packChecksum = rs.getString("pack_checksum"),
            currency = rs.getString("currency"),
            result = json.readValue(rs.getString("result"), ComputedReturn::class.java),
            checksum = rs.getString("checksum"),
            closedAt = rs.instant("closed_at"),
            closedBy = rs.getString("closed_by"),
            files = emptyList(),
        )
}
