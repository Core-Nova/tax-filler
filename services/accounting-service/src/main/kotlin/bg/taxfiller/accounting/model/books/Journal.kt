package bg.taxfiller.accounting.model.books

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.annotation.JsonIgnore
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Where a journal entry came from: the codes on the wire and in the table. */
object EntrySources {
    const val MANUAL = "manual"
    const val VAT_ENTRY = "vat_entry"
    const val PAYROLL_RUN = "payroll_run"
    const val BANK = "bank"
    const val DEPRECIATION = "depreciation"
    const val ASSET_DISPOSAL = "asset_disposal"
    const val YEAR_CLOSE = "year_close"
    const val IMPORT = "import"

    /** Every source, those a person may name when they type an entry first. */
    val ALL = setOf(MANUAL, IMPORT, VAT_ENTRY, PAYROLL_RUN, BANK, DEPRECIATION, ASSET_DISPOSAL, YEAR_CLOSE)
    val TYPED = setOf(MANUAL, IMPORT)
}

/** The paper behind an entry. */
data class EntryDocument(
    val type: String? = null,
    val number: String? = null,
    val date: LocalDate? = null,
    /** document-service's id, when the paper is there. */
    val id: UUID? = null,
)

/** What an entry was made from; [version] is the record's when it was read. [ref] is an id or a period. */
data class EntryOrigin(
    val ref: String,
    val version: Int? = null,
    /** The posting rule and why it was chosen (codes of `texts.yaml`). */
    val rule: String? = null,
    val reasons: List<String> = emptyList(),
)

/** What the JSON column of an entry holds: everything but its lines. */
data class EntryHeader(
    val entryDate: LocalDate,
    val description: String,
    val document: EntryDocument? = null,
    val source: String = EntrySources.MANUAL,
    val origin: EntryOrigin? = null,
    val currency: String,
    /** Given when it is posted: 1, 2, 3 ... within the year of [entryDate], without gaps. */
    val number: Int? = null,
    /** The entry this one takes back. */
    val reversalOf: UUID? = null,
    val createdBy: String,
    val postedBy: String? = null,
    val postedAt: Instant? = null,
)

/** One line: an amount on one side of one account. [currencyAmount] is only noted, sums are in the books' currency. */
data class JournalLine(
    val accountId: UUID,
    /** The number of the account; read, never stored. */
    val accountCode: String? = null,
    val debit: BigDecimal = BigDecimal.ZERO,
    val credit: BigDecimal = BigDecimal.ZERO,
    val partnerId: String? = null,
    val partnerName: String? = null,
    val dueOn: LocalDate? = null,
    val note: String? = null,
    val currency: String? = null,
    val currencyAmount: BigDecimal? = null,
) {
    /** More than nothing: on the debit side; less: on the credit side. */
    @get:JsonIgnore
    val signed: BigDecimal get() = debit - credit

    /** The partner by identifier, or by name when there is none; empty when neither is known. */
    @get:JsonIgnore
    val partnerKey: String get() = Partners.key(partnerId, partnerName)

    /** The same line on the other side. */
    fun mirrored(): JournalLine = copy(debit = credit, credit = debit, currencyAmount = currencyAmount?.negate())
}

/** How partners are recognised across records. */
object Partners {
    fun key(
        id: String?,
        name: String?,
    ): String = normalised(id?.ifBlank { null } ?: name.orEmpty())

    fun normalised(text: String): String = text.uppercase().filter { it.isLetterOrDigit() }
}

/** A journal entry: its header and lines, the first line being number 1. */
data class JournalEntry(
    val header: EntryHeader,
    val lines: List<JournalLine>,
    /** The entry that took this one back; read, never stored with it. */
    val reversedBy: UUID? = null,
) {
    val total: BigDecimal get() = lines.sumOf { it.debit }
}

/** What a person types of an entry. */
data class EntryInput(
    val entryDate: LocalDate,
    val description: String = "",
    val document: EntryDocument? = null,
    val lines: List<JournalLine> = emptyList(),
)

/**
 * `draft` changes nothing in the books; `posted` counts, has a number and never changes (the database refuses it too): a
 * mistake is taken back with a reversing entry.
 */
object JournalStatus {
    const val DRAFT = "draft"
    const val POSTED = "posted"
    const val REVERSE = "reverse"

    val MACHINE =
        StateMachine<Unit>(
            RecordTypes.JOURNAL_ENTRY,
            mapOf(DRAFT to Tone.WARNING, POSTED to Tone.SUCCESS),
            listOf(Transition("post", setOf(DRAFT), POSTED, AccountingPermissions.WRITE)),
        )
}

/** Which entries a list shows, beside the common filters. */
data class JournalFilter(
    val source: String? = null,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
    val account: UUID? = null,
    /** Part of the description or of a document number. */
    val text: String? = null,
)

/** One line of an entry, by its number. */
data class LineRef(
    val entryId: UUID,
    val lineNo: Int,
)

/** [counter] settles [amount] of [item]: both are then less open by it. */
data class Settlement(
    val item: LineRef,
    val counter: LineRef,
    val amount: BigDecimal,
)
