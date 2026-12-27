package bg.taxfiller.accounting.model.vat

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.annotation.JsonIgnore
import com.fasterxml.jackson.annotation.JsonValue
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** The two VAT ledgers. [engineName] is tax-engine's `VatLedgerName`. */
enum class Ledger(
    @get:JsonValue val key: String,
    val engineName: String,
) {
    SALES("sales", "SALES"),
    PURCHASES("purchases", "PURCHASES"),
    ;

    companion object {
        fun ofKey(key: String): Ledger? = entries.firstOrNull { it.key == key }

        fun ofEngine(name: String?): Ledger? = entries.firstOrNull { it.engineName == name }
    }
}

/** Where a ledger entry came from. */
enum class EntrySource(
    @get:JsonValue val key: String,
) {
    TYPED("typed"),
    DOCUMENT("document"),
    IMPORT("import"),
    ;

    companion object {
        fun ofKey(key: String): EntrySource = entries.first { it.key == key }
    }
}

/**
 * What a person can type of one ledger entry (one document). [amounts] are by printed ledger column (`"11"`): which
 * columns, document types and kinds exist is the rule pack's knowledge (tax-engine `vat/layout`), never this service's.
 * [acceptDuplicate] is the person's word that an entry like another one is meant to be there.
 */
data class EntryFields(
    val ledger: Ledger,
    val documentType: String,
    val documentNumber: String = "",
    val documentDate: LocalDate? = null,
    val taxEventDate: LocalDate? = null,
    val branch: Int? = null,
    val partnerId: String? = null,
    val partnerName: String? = null,
    val subject: String? = null,
    val operationKind: String? = null,
    val expenseKind: String? = null,
    val amounts: Map<String, BigDecimal> = emptyMap(),
    val acceptDuplicate: Boolean = false,
) {
    /** Leading zeros, spaces, case and punctuation do not make another document: `№ 0000000042` and `42` are one. Empty without a number. */
    @get:JsonIgnore
    val numberKey: String get() = normalised(documentNumber).let { it.trimStart('0').ifEmpty { it.take(1) } }

    /** The partner by identifier, or by name when no identifier was given; empty when neither was. */
    @get:JsonIgnore
    val partnerKey: String get() = normalised(partnerId ?: partnerName.orEmpty())

    private fun normalised(text: String): String = text.uppercase().filter { it.isLetterOrDigit() }
}

/** The confirmed firm document an entry was made from (document-service's id and the version that was confirmed). */
data class SourceDocument(
    val id: UUID,
    val version: Int,
)

/** One ledger entry as stored: what was typed plus what the service keeps about it. */
data class VatEntry(
    val periodId: UUID,
    val fields: EntryFields,
    val source: EntrySource,
    val document: SourceDocument? = null,
    val importId: UUID? = null,
    /** Codes of tax-engine's reasons why a person must decide; empty when the proposal was sure. */
    val needsPerson: List<String> = emptyList(),
    /** The serial number in the ledger, given when the month closes. */
    val orderNo: Int? = null,
    /** Other entries of the entity with the same ledger, type, number and partner (not excluded); read, not stored. */
    val duplicates: Int = 0,
    /** The account that entered it, or `system`. */
    val createdBy: String,
) {
    val blockedByDuplicate: Boolean get() = duplicates > 0 && !fields.acceptDuplicate
}

/** Statuses of an entry: `draft` counts in no return, `ready` does, `excluded` stays visible and counts in none. */
object EntryStatus {
    const val DRAFT = "draft"
    const val READY = "ready"
    const val EXCLUDED = "excluded"

    const val MARK_READY = "mark_ready"
    const val EXCLUDE = "exclude"
    const val MARK_DRAFT = "mark_draft"

    val MACHINE =
        StateMachine<VatEntry>(
            RecordTypes.VAT_ENTRY,
            mapOf(DRAFT to Tone.WARNING, READY to Tone.SUCCESS, EXCLUDED to Tone.NEUTRAL),
            listOf(
                Transition(
                    MARK_READY,
                    setOf(DRAFT),
                    READY,
                    AccountingPermissions.WRITE,
                    guard = { if (it.blockedByDuplicate) "duplicate_entry" else null },
                ),
                Transition(EXCLUDE, setOf(DRAFT, READY), EXCLUDED, AccountingPermissions.WRITE),
                Transition(MARK_DRAFT, setOf(READY, EXCLUDED), DRAFT, AccountingPermissions.WRITE),
            ),
        )
}
