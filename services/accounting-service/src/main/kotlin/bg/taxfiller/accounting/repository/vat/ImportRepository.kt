package bg.taxfiller.accounting.repository.vat

import bg.taxfiller.accounting.model.vat.VatImport
import bg.taxfiller.accounting.repository.sql
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import java.util.UUID

/** The imports of other programs' files: kept so that one package is not read twice into a month. */
interface ImportStore {
    fun exists(
        firmId: UUID,
        periodId: UUID,
        checksum: String,
    ): Boolean

    fun insert(
        firmId: UUID,
        import: VatImport,
        by: String,
    )
}

class JdbcImportRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) : ImportStore {
    override fun exists(
        firmId: UUID,
        periodId: UUID,
        checksum: String,
    ): Boolean =
        jdbc
            .sql("select exists (select 1 from vat_import where firm_id = ? and period_id = ? and checksum = ?)")
            .params(firmId, periodId, checksum)
            .query(Boolean::class.java)
            .single()

    override fun insert(
        firmId: UUID,
        import: VatImport,
        by: String,
    ) {
        jdbc
            .sql(
                "insert into vat_import (id, firm_id, period_id, checksum, files, entries, findings, declared, created_at, created_by) " +
                    "values (?, ?, ?, ?, ?, ?, cast(? as jsonb), cast(? as jsonb), ?, ?)",
            ).params(
                import.id,
                firmId,
                import.periodId,
                import.checksum,
                import.files.toTypedArray(),
                import.entries,
                json.writeValueAsString(import.findings),
                json.writeValueAsString(import.declaredCells),
                import.createdAt.sql(),
                by,
            ).update()
    }
}
