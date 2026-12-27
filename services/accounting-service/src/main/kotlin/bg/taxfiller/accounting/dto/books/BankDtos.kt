package bg.taxfiller.accounting.dto.books

import bg.taxfiller.accounting.model.EngineNote
import bg.taxfiller.records.RecordEnvelope
import jakarta.validation.Valid
import jakarta.validation.constraints.NotNull
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** `BankMovementInput`: one movement as document-service read it from the statement. */
data class BankMovementInput(
    @field:NotNull val position: Int? = null,
    @field:NotNull val bookingDate: LocalDate? = null,
    val valueDate: LocalDate? = null,
    @field:NotNull val amount: BigDecimal? = null,
    @field:NotNull val currency: String? = null,
    val bookAmount: BigDecimal? = null,
    val counterpartyName: String? = null,
    val counterpartyIban: String? = null,
    val reference: String? = null,
    val entryKey: String? = null,
)

/** `BankStatementImport`: the movements of one statement for one account of the company. */
data class BankStatementImport(
    @field:NotNull val entityId: UUID? = null,
    @field:NotNull val accountId: UUID? = null,
    @field:NotNull val statementId: UUID? = null,
    @field:Valid val movements: List<BankMovementInput> = emptyList(),
)

/** `BankStatementImported`: [known] movements of the statement were there already. */
data class BankStatementImported(
    val created: Int,
    val known: Int,
)

/** The filters of the movements beside those every list has. */
data class MovementListParams(
    val account: UUID? = null,
    val statement: UUID? = null,
    val from: String? = null,
    val to: String? = null,
)

/** `BankMovementData`. */
data class BankMovementData(
    val entityId: UUID,
    val clientId: UUID,
    val accountId: UUID,
    val statementId: UUID,
    val position: Int,
    val bookingDate: LocalDate,
    val valueDate: LocalDate?,
    val amount: BigDecimal,
    val currency: String,
    val bookAmount: BigDecimal?,
    val counterpartyName: String?,
    val counterpartyIban: String?,
    val reference: String?,
    val entryKey: String?,
)

/** `BankMatchData`: what a person accepted for a movement, and why it looked right. */
data class BankMatchData(
    val id: UUID,
    val entryId: UUID,
    val amount: BigDecimal,
    val score: Int?,
    val reasons: List<EngineNote>,
    val matchedBy: String,
    val matchedAt: Instant,
)

/** `BankMovementView`: a movement with its matches and what is [left] of it. */
data class BankMovementView(
    val movement: RecordEnvelope<BankMovementData>,
    val matches: List<BankMatchData>,
    val left: BigDecimal,
    val seenBefore: Boolean,
)

/** `OpenItemData`: a line of a receivable or payable account that is not settled; amounts are debit less credit. */
data class OpenItemData(
    val entryId: UUID,
    val lineNo: Int,
    val accountId: UUID,
    val accountCode: String,
    val partnerId: String?,
    val partnerName: String?,
    val documentNumber: String?,
    val date: LocalDate,
    val dueOn: LocalDate?,
    val amount: BigDecimal,
    val remaining: BigDecimal,
    /** Days after the day it was due; null in a suggestion. */
    val days: Long?,
    val band: String?,
)

/** `MatchSuggestionData`: [amount] is what the movement would settle of the item. */
data class MatchSuggestionData(
    val item: OpenItemData,
    val amount: BigDecimal,
    val score: Int,
    val reasons: List<EngineNote>,
)

/** `MatchSuggestionList`, best first. */
data class MatchSuggestionList(
    val items: List<MatchSuggestionData>,
)

/** `MatchItem`: how much of one open item the movement settles. */
data class MatchItem(
    @field:NotNull val entryId: UUID? = null,
    @field:NotNull val lineNo: Int? = null,
    @field:NotNull val amount: BigDecimal? = null,
)

/** `MatchAccept`. */
data class MatchAccept(
    @field:Valid val items: List<MatchItem> = emptyList(),
)

/** `MatchUndo`: [date] is the day of the reversing entry when the match was posted. */
data class MatchUndo(
    @field:NotNull val matchId: UUID? = null,
    val date: LocalDate? = null,
)
