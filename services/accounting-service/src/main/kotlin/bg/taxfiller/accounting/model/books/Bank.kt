package bg.taxfiller.accounting.model.books

import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.Tone
import bg.taxfiller.records.Transition
import com.fasterxml.jackson.annotation.JsonIgnore
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * One movement of a bank statement, in the shape document-service reads statements in (`BankTransaction`). [amount] over
 * zero came in, under zero went out. [bookAmount]: the same in the books' currency, when [currency] is another one.
 */
data class BankMovement(
    val accountId: UUID,
    /** The statement it came with (document-service's document id) and its place there. */
    val statementId: UUID,
    val position: Int,
    val bookingDate: LocalDate,
    val valueDate: LocalDate? = null,
    val amount: BigDecimal,
    val currency: String,
    val bookAmount: BigDecimal? = null,
    val counterpartyName: String? = null,
    val counterpartyIban: String? = null,
    val reference: String? = null,
    /** The same movement in another file has the same key; it is not unique inside one. */
    val entryKey: String? = null,
) {
    /** What it is in the books' currency. */
    @get:JsonIgnore
    val inBooks: BigDecimal get() = bookAmount ?: amount

    companion object {
        /** Who paid and why: a person's data more often than not. */
        val SEALED = setOf("counterpartyName", "counterpartyIban", "reference")
    }
}

/**
 * `open` until a person deals with it. `partly` and `matched` follow from what they accepted and undid (moves the service
 * makes, never asked for as such); `ignored` is their word that the books do not need it.
 */
object MovementStatus {
    const val OPEN = "open"
    const val PARTLY = "partly"
    const val MATCHED = "matched"
    const val IGNORED = "ignored"

    /** What makes the automatic moves. */
    private const val BY_MATCHES = "bank_matches"

    val MACHINE =
        StateMachine<Unit>(
            RecordTypes.BANK_MOVEMENT,
            mapOf(OPEN to Tone.WARNING, PARTLY to Tone.WARNING, MATCHED to Tone.SUCCESS, IGNORED to Tone.NEUTRAL),
            listOf(
                Transition("ignore", setOf(OPEN), IGNORED, AccountingPermissions.WRITE),
                Transition("restore", setOf(IGNORED), OPEN, AccountingPermissions.WRITE),
                Transition("match", setOf(OPEN, PARTLY), MATCHED, AccountingPermissions.WRITE, automatic = BY_MATCHES),
                Transition("match_part", setOf(OPEN, MATCHED), PARTLY, AccountingPermissions.WRITE, automatic = BY_MATCHES),
                Transition("undo_match", setOf(PARTLY, MATCHED), OPEN, AccountingPermissions.WRITE, automatic = BY_MATCHES),
            ),
            isSystem = { false },
        )
}

/** What was accepted for a movement: the entry made of it and the part of the movement it covers. */
data class BankMatch(
    val id: UUID,
    val movementId: UUID,
    val entryId: UUID,
    val amount: BigDecimal,
    /** Null when the entry came from a rule and not from open items. */
    val score: Int?,
    val reasons: List<String>,
    val matchedBy: String,
    val matchedAt: Instant,
)

/** A movement with what was accepted for it. [left] is not covered yet; [seenBefore]: another statement has its key. */
data class MovementView(
    val record: RecordView<BankMovement>,
    val matches: List<BankMatch>,
    val left: BigDecimal,
    val seenBefore: Boolean,
)

/** An open item that may be what a movement pays, how sure that is (0 to 100) and why. */
data class MatchSuggestion(
    val item: OpenItem,
    val amount: BigDecimal,
    val score: Int,
    val reasons: List<String>,
)

/** How much of one open item a movement settles. */
data class MatchPart(
    val item: LineRef,
    val amount: BigDecimal,
)

/** Which movements a list shows, beside the common filters. */
data class MovementFilter(
    val account: UUID? = null,
    val statement: UUID? = null,
    val from: LocalDate? = null,
    val to: LocalDate? = null,
)
