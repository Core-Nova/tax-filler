package bg.taxfiller.filing.repository

import bg.taxfiller.filing.crypto.EncryptedValue
import bg.taxfiller.filing.entity.TaxpayerDetailsRow
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Repository
import java.sql.ResultSet
import java.util.UUID

/**
 * Reads and writes the one `taxpayer_details` row of a case. Knows nothing about keys: the sealed columns and the sealed
 * details document (CY10) pass through.
 */
@Repository
class TaxpayerDetailsRepository(
    private val jdbc: JdbcClient,
    private val json: ObjectMapper,
) {
    fun find(caseId: UUID): TaxpayerDetailsRow? =
        jdbc
            .sql(
                """
                select case_id, first_name, middle_name, last_name, egn_enc, egn_kid, iban_enc, iban_kid, address_enc, address_kid,
                       phone, email, details::text as details, updated_by, tax_residence, children_enc, children_kid,
                       spouse_enc, spouse_kid, repaired_home_enc, repaired_home_kid, details_enc, details_kid,
                       details_schema_version
                  from taxpayer_details where case_id = ?
                """.trimIndent(),
            ).param(caseId)
            .query(::map)
            .optional()
            .orElse(null)

    /** The computation inputs only; they are plain, so nothing is opened. */
    fun detailValues(caseId: UUID): Map<String, String> =
        jdbc
            .sql("select details::text from taxpayer_details where case_id = ?")
            .param(caseId)
            .query(String::class.java)
            .optional()
            .map { json.readValue(it, STRINGS) }
            .orElse(emptyMap())

    fun save(row: TaxpayerDetailsRow) {
        jdbc
            .sql(
                """
                insert into taxpayer_details (case_id, first_name, middle_name, last_name, egn_enc, egn_kid, iban_enc, iban_kid,
                                              address_enc, address_kid, phone, email, details, updated_by, tax_residence,
                                              children_enc, children_kid, spouse_enc, spouse_kid, repaired_home_enc,
                                              repaired_home_kid, details_enc, details_kid, details_schema_version)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                on conflict (case_id) do update set
                    first_name = excluded.first_name, middle_name = excluded.middle_name, last_name = excluded.last_name,
                    egn_enc = excluded.egn_enc, egn_kid = excluded.egn_kid, iban_enc = excluded.iban_enc, iban_kid = excluded.iban_kid,
                    address_enc = excluded.address_enc, address_kid = excluded.address_kid, phone = excluded.phone,
                    email = excluded.email, details = excluded.details, updated_by = excluded.updated_by,
                    tax_residence = excluded.tax_residence, children_enc = excluded.children_enc,
                    children_kid = excluded.children_kid, spouse_enc = excluded.spouse_enc, spouse_kid = excluded.spouse_kid,
                    repaired_home_enc = excluded.repaired_home_enc, repaired_home_kid = excluded.repaired_home_kid,
                    details_enc = excluded.details_enc, details_kid = excluded.details_kid,
                    details_schema_version = excluded.details_schema_version, updated_at = now()
                """.trimIndent(),
            ).params(
                listOf(
                    row.caseId,
                    row.firstName,
                    row.middleName,
                    row.lastName,
                    row.egn?.payload,
                    row.egn?.keyId,
                    row.iban?.payload,
                    row.iban?.keyId,
                    row.address?.payload,
                    row.address?.keyId,
                    row.phone,
                    row.email,
                    json.writeValueAsString(row.details),
                    row.updatedBy,
                    row.taxResidence,
                    row.children?.payload,
                    row.children?.keyId,
                    row.spouse?.payload,
                    row.spouse?.keyId,
                    row.repairedHome?.payload,
                    row.repairedHome?.keyId,
                    row.document?.payload,
                    row.document?.keyId,
                    row.documentSchema,
                ),
            ).update()
    }

    private fun map(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") row: Int,
    ) = TaxpayerDetailsRow(
        caseId = rs.getObject("case_id", UUID::class.java),
        firstName = rs.getString("first_name"),
        middleName = rs.getString("middle_name"),
        lastName = rs.getString("last_name"),
        egn = sealed(rs, "egn"),
        iban = sealed(rs, "iban"),
        address = sealed(rs, "address"),
        phone = rs.getString("phone"),
        email = rs.getString("email"),
        details = json.readValue(rs.getString("details"), STRINGS),
        updatedBy = rs.getObject("updated_by", UUID::class.java),
        taxResidence = rs.getString("tax_residence"),
        children = sealed(rs, "children"),
        spouse = sealed(rs, "spouse"),
        repairedHome = sealed(rs, "repaired_home"),
        document = sealed(rs, "details"),
        documentSchema = rs.getObject("details_schema_version") as Int?,
    )

    private fun sealed(
        rs: ResultSet,
        name: String,
    ): EncryptedValue? = rs.getString("${name}_enc")?.let { EncryptedValue(rs.getString("${name}_kid"), it) }

    private companion object {
        val STRINGS = object : TypeReference<Map<String, String>>() {}
    }
}
