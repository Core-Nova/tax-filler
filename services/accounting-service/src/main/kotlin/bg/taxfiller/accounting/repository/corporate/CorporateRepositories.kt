package bg.taxfiller.accounting.repository.corporate

import bg.taxfiller.accounting.entity.EntityRecordRow
import bg.taxfiller.accounting.model.corporate.ClosedYear
import bg.taxfiller.accounting.model.corporate.CorporateResult
import bg.taxfiller.accounting.model.corporate.YearSnapshot
import bg.taxfiller.accounting.repository.EntityRecordStore
import bg.taxfiller.accounting.repository.JdbcEntityRecordRepository
import bg.taxfiller.accounting.repository.instant
import bg.taxfiller.accounting.repository.sql
import bg.taxfiller.accounting.repository.uuid
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** The company tax years: one per client entity and tax year. */
interface CorporateYearStore : EntityRecordStore {
    fun ofYear(
        firmId: UUID,
        entityId: UUID,
        taxYear: Int,
    ): EntityRecordRow?
}

class JdbcCorporateYearRepository(
    jdbc: JdbcClient,
) : JdbcEntityRecordRepository(jdbc, "corporate_year", "t.tax_year desc, t.id"),
    CorporateYearStore {
    override fun ofYear(
        firmId: UUID,
        entityId: UUID,
        taxYear: Int,
    ): EntityRecordRow? = one("firm_id = ? and entity_id = ? and tax_year = ?", firmId, entityId, taxYear)

    override fun insertRow(row: EntityRecordRow) {
        jdbc
            .sql(
                "insert into corporate_year (id, firm_id, client_id, entity_id, tax_year, version, status, data, created_at, updated_at) " +
                    "values (:id, :firm, :client, :entity, (cast(:data as jsonb) ->> 'taxYear')::int, :version, :status, " +
                    "cast(:data as jsonb), :created, :updated)",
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

/** What each year was last computed to. */
interface CorporateResultStore {
    fun find(
        firmId: UUID,
        yearId: UUID,
    ): CorporateResult?

    fun put(
        firmId: UUID,
        yearId: UUID,
        result: CorporateResult,
    )
}

class JdbcCorporateResultRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : CorporateResultStore {
    override fun find(
        firmId: UUID,
        yearId: UUID,
    ): CorporateResult? =
        jdbc
            .sql("select result from corporate_result where firm_id = ? and year_id = ?")
            .params(firmId, yearId)
            .query { rs, _ -> json.readValue(rs.getString("result"), CorporateResult::class.java) }
            .optional()
            .orElse(null)

    override fun put(
        firmId: UUID,
        yearId: UUID,
        result: CorporateResult,
    ) {
        jdbc
            .sql(
                "insert into corporate_result (year_id, firm_id, result) values (?, ?, cast(? as jsonb)) " +
                    "on conflict (year_id) do update set result = excluded.result",
            ).params(yearId, firmId, json.writeValueAsString(result))
            .update()
    }
}

/** What each year was closed with; written once and never changed. */
interface CorporateSnapshotStore {
    /** Keeps [snapshot]; [content] is its content as the text its checksum was made of. */
    fun insert(
        firmId: UUID,
        snapshot: YearSnapshot,
        content: String,
    )

    /** Every close of the year, newest first. */
    fun ofYear(
        firmId: UUID,
        yearId: UUID,
    ): List<YearSnapshot>
}

class JdbcCorporateSnapshotRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : CorporateSnapshotStore {
    override fun insert(
        firmId: UUID,
        snapshot: YearSnapshot,
        content: String,
    ) {
        jdbc
            .sql(
                "insert into corporate_snapshot (id, firm_id, year_id, revision, pack_version, pack_checksum, currency, content, " +
                    "checksum, closed_at, closed_by) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            ).params(
                snapshot.id,
                firmId,
                snapshot.yearId,
                snapshot.revision,
                snapshot.packVersion,
                snapshot.packChecksum,
                snapshot.currency,
                content,
                snapshot.checksum,
                snapshot.closedAt.sql(),
                snapshot.closedBy,
            ).update()
    }

    override fun ofYear(
        firmId: UUID,
        yearId: UUID,
    ): List<YearSnapshot> =
        jdbc
            .sql("select * from corporate_snapshot where firm_id = ? and year_id = ? order by revision desc")
            .params(firmId, yearId)
            .query { rs, _ ->
                YearSnapshot(
                    id = rs.uuid("id"),
                    yearId = rs.uuid("year_id"),
                    revision = rs.getInt("revision"),
                    packVersion = rs.getString("pack_version"),
                    packChecksum = rs.getString("pack_checksum"),
                    currency = rs.getString("currency"),
                    content = json.readValue(rs.getString("content"), ClosedYear::class.java),
                    checksum = rs.getString("checksum"),
                    closedAt = rs.instant("closed_at"),
                    closedBy = rs.getString("closed_by"),
                )
            }.list()
}
