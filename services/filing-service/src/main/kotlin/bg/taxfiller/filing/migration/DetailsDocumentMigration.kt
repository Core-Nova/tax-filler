package bg.taxfiller.filing.migration

import bg.taxfiller.filing.crypto.AesGcmFieldCipher
import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.crypto.KeyProvider
import bg.taxfiller.filing.entity.TaxpayerDetailsRow
import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.DetailsDocument
import com.fasterxml.jackson.databind.ObjectMapper
import org.flywaydb.core.api.MigrationVersion
import org.flywaydb.core.api.migration.Context
import org.flywaydb.core.api.migration.JavaMigration
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.sql.Connection
import java.sql.ResultSet
import java.util.UUID

/**
 * Flyway V24 (CY10): seals a details document for every `taxpayer_details` row that has none, from the row's sealed
 * columns (V23 added the document columns). A Kotlin migration because SQL cannot open the columns: it needs the field
 * keys, so it is a Spring bean (Spring Boot hands `JavaMigration` beans to Flyway) using [TaxpayerDetailsMapper]. Runs
 * in Flyway's transaction: a row whose columns cannot be opened (a key this deployment lacks) fails the migration and
 * the service does not start, rather than leaving the row half migrated. Logs counts only.
 *
 * It seals and opens with the service-wide field keys, never with a taxpayer's data key (AC09): those keys arrived with V26,
 * so no row is sealed with one here, and the beans that read them wait for Flyway, which is running this. The re-seal job
 * moves the documents to the data keys later.
 */
@Component
class DetailsDocumentMigration(
    keys: KeyProvider,
    json: ObjectMapper,
) : JavaMigration {
    private val mapper = TaxpayerDetailsMapper(AesGcmFieldCipher(keys), json)

    override fun getVersion(): MigrationVersion = MigrationVersion.fromVersion(VERSION)

    override fun getDescription(): String = "seal details document"

    /** Fixed: the migration's behaviour is part of the schema history, like the text of a SQL migration. */
    override fun getChecksum(): Int = CHECKSUM

    override fun canExecuteInTransaction(): Boolean = true

    override fun migrate(context: Context) {
        val connection = context.connection
        val rows = rowsWithoutDocument(connection)
        connection.prepareStatement(UPDATE).use { update ->
            rows.forEach { row ->
                val document = mapper.documentFromColumns(row)
                update.setString(1, document.payload)
                update.setString(2, document.keyId)
                update.setInt(3, DetailsDocument.CURRENT_SCHEMA)
                update.setObject(4, row.caseId)
                update.addBatch()
            }
            if (rows.isNotEmpty()) update.executeBatch()
        }
        log.info("details documents sealed for {} rows", rows.size)
    }

    private fun rowsWithoutDocument(connection: Connection): List<TaxpayerDetailsRow> =
        connection.prepareStatement(SELECT).use { select ->
            select.executeQuery().use { rs ->
                generateSequence { if (rs.next()) rowOf(rs) else null }.toList()
            }
        }

    /** Only what the document is made of; the rest of the row is not read. */
    private fun rowOf(rs: ResultSet): TaxpayerDetailsRow =
        TaxpayerDetailsRow(
            caseId = rs.getObject("case_id", UUID::class.java),
            firstName = null,
            middleName = null,
            lastName = null,
            egn = sealed(rs, "egn"),
            iban = sealed(rs, "iban"),
            address = sealed(rs, "address"),
            phone = null,
            email = null,
            details = emptyMap(),
            updatedBy = rs.getObject("updated_by", UUID::class.java),
            taxResidence = rs.getString("tax_residence"),
            children = sealed(rs, "children"),
            spouse = sealed(rs, "spouse"),
            repairedHome = sealed(rs, "repaired_home"),
        )

    private fun sealed(
        rs: ResultSet,
        name: String,
    ): EncryptedValue? = rs.getString("${name}_enc")?.let { EncryptedValue(rs.getString("${name}_kid"), it) }

    private companion object {
        const val VERSION = "24"
        const val CHECKSUM = 2026_12_10
        val log = LoggerFactory.getLogger(DetailsDocumentMigration::class.java)
        val SELECT =
            """
            select case_id, updated_by, egn_enc, egn_kid, iban_enc, iban_kid, address_enc, address_kid, tax_residence,
                   children_enc, children_kid, spouse_enc, spouse_kid, repaired_home_enc, repaired_home_kid
              from taxpayer_details
             where details_enc is null
             for update
            """.trimIndent()
        const val UPDATE =
            "update taxpayer_details set details_enc = ?, details_kid = ?, details_schema_version = ? where case_id = ?"
    }
}
