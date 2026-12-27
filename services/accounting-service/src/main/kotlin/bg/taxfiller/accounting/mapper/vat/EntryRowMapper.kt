package bg.taxfiller.accounting.mapper.vat

import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.EntrySource
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.SourceDocument
import bg.taxfiller.accounting.model.vat.VatEntry
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.readValue
import java.math.BigDecimal
import java.sql.Date
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.LocalDate
import java.util.UUID

/** Turns rows of `vat_entry` (with the computed column `duplicates`) into entries and back. */
class EntryRowMapper(
    private val json: ObjectMapper,
) {
    fun read(
        rs: ResultSet,
        @Suppress("UNUSED_PARAMETER") index: Int,
    ): Stored<VatEntry> =
        Stored(
            id = rs.getObject("id", UUID::class.java),
            firmId = rs.getObject("firm_id", UUID::class.java),
            clientId = rs.getObject("client_id", UUID::class.java),
            entityId = rs.getObject("entity_id", UUID::class.java),
            version = rs.getInt("version"),
            status = rs.getString("status"),
            data = entry(rs),
            createdAt = rs.getTimestamp("created_at").toInstant(),
            updatedAt = rs.getTimestamp("updated_at").toInstant(),
        )

    private fun entry(rs: ResultSet): VatEntry =
        VatEntry(
            periodId = rs.getObject("period_id", UUID::class.java),
            fields = fields(rs),
            source = EntrySource.ofKey(rs.getString("source")),
            document = rs.getObject("source_id", UUID::class.java)?.let { SourceDocument(it, rs.getInt("source_version")) },
            importId = rs.getObject("import_id", UUID::class.java),
            needsPerson = (rs.getArray("needs_person").array as Array<*>).filterIsInstance<String>(),
            orderNo = rs.getInt("order_no").takeUnless { rs.wasNull() },
            duplicates = rs.getInt("duplicates"),
            createdBy = rs.getString("created_by"),
        )

    private fun fields(rs: ResultSet): EntryFields =
        EntryFields(
            ledger = Ledger.ofKey(rs.getString("ledger")) ?: error("unknown ledger"),
            documentType = rs.getString("document_type"),
            documentNumber = rs.getString("document_number"),
            documentDate = rs.getObject("document_date", LocalDate::class.java),
            taxEventDate = rs.getObject("tax_event_date", LocalDate::class.java),
            branch = rs.getInt("branch").takeUnless { rs.wasNull() },
            partnerId = rs.getString("partner_id"),
            partnerName = rs.getString("partner_name"),
            subject = rs.getString("subject"),
            operationKind = rs.getString("operation_kind"),
            expenseKind = rs.getString("expense_kind"),
            amounts = json.readValue<Map<String, BigDecimal>>(rs.getString("amounts")),
            acceptDuplicate = rs.getBoolean("accept_duplicate"),
        )

    /** The named parameters of the insert and the update. */
    fun columns(entry: Stored<VatEntry>): Map<String, Any?> {
        val data = entry.data
        val fields = data.fields
        return mapOf(
            "id" to entry.id,
            "firm" to entry.firmId,
            "client" to entry.clientId,
            "entity" to entry.entityId,
            "period" to data.periodId,
            "version" to entry.version,
            "status" to entry.status,
            "ledger" to fields.ledger.key,
            "source" to data.source.key,
            "documentType" to fields.documentType,
            "documentNumber" to fields.documentNumber,
            "documentDate" to fields.documentDate?.let(Date::valueOf),
            "taxEventDate" to fields.taxEventDate?.let(Date::valueOf),
            "branch" to fields.branch,
            "partnerId" to fields.partnerId,
            "partnerName" to fields.partnerName,
            "subject" to fields.subject,
            "operationKind" to fields.operationKind,
            "expenseKind" to fields.expenseKind,
            "amounts" to json.writeValueAsString(fields.amounts.mapValues { (_, amount) -> amount.toPlainString() }),
            "sourceId" to data.document?.id,
            "sourceVersion" to data.document?.version,
            "importId" to data.importId,
            "needsPerson" to data.needsPerson.toTypedArray(),
            "acceptDuplicate" to fields.acceptDuplicate,
            "orderNo" to data.orderNo,
            "numberKey" to fields.numberKey,
            "partnerKey" to fields.partnerKey,
            "createdAt" to Timestamp.from(entry.createdAt),
            "updatedAt" to Timestamp.from(entry.updatedAt),
            "createdBy" to data.createdBy,
        )
    }
}
