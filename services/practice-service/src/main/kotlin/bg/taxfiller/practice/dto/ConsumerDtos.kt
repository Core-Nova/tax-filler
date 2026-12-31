package bg.taxfiller.practice.dto

import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

// V44 schemas of contracts/openapi/practice.yaml: what a private person is told before accepting, and the contract.

private const val TEXT_VERSION = "^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$"

/** `LocalText`: one text in both languages. */
data class LocalTextBody(
    val bg: String,
    val en: String,
)

/** `ConsumerStatement`: words the person states, and their version to send back. */
data class ConsumerStatementBody(
    val version: String,
    val bg: String,
    val en: String,
)

/** `ConsumerTrader`: who the contract is with. */
data class ConsumerTraderBody(
    val name: String,
    val seat: String,
    val address: String,
    val phone: String,
    val email: String,
    val registerEntry: String,
    val vatRegistered: Boolean,
    val vatNumber: String?,
)

/** `ConsumerLine`: a service of the proposal with its price including VAT ([vatRate] null: the firm charges none). */
data class ConsumerLineBody(
    val index: Int,
    val serviceKey: String,
    val name: String,
    val description: String?,
    val entityName: String?,
    val from: LocalDate?,
    val to: LocalDate?,
    val period: String?,
    val recurrence: String,
    val basis: String,
    val price: MoneyData,
    val vatRate: String?,
    val priceTerms: LocalTextBody?,
)

/** `ConsumerWithdrawalLine`: what a line costs after the withdrawal; [payable] null: not known (yet). */
data class ConsumerWithdrawalLineBody(
    val index: Int,
    val basis: String,
    val price: MoneyData,
    val performedPercent: String?,
    val payable: MoneyData?,
)

/** `ConsumerWithdrawal`: the receipt. [settled] false: the firm still has to say how much was done. */
data class ConsumerWithdrawalBody(
    val receivedAt: Instant,
    val statementVersion: String,
    val consumerName: String,
    val lines: List<ConsumerWithdrawalLineBody>,
    val payable: MoneyData?,
    val notOwed: MoneyData?,
    val refundBy: LocalDate,
    val settled: Boolean,
)

/** `ConsumerContract`: the contract once accepted. */
data class ConsumerContractBody(
    val concludedAt: Instant,
    val withdrawalEndsAt: Instant,
    val lastDay: LocalDate,
    val earlyStart: Boolean,
    val startsAt: Instant,
    val started: Boolean,
    val canWithdraw: Boolean,
    val withdrawal: ConsumerWithdrawalBody?,
)

/** `ConsumerBlock`: the information before the order and, once accepted, the contract. */
data class ConsumerBlockBody(
    val informationVersion: String,
    val informationHash: String,
    val text: LocalTextBody,
    val trader: ConsumerTraderBody,
    val lines: List<ConsumerLineBody>,
    val total: MoneyData?,
    val withdrawalDays: Long,
    val refundDays: Long,
    val expressRequest: ConsumerStatementBody,
    val withdrawalAcknowledgement: ConsumerStatementBody,
    val withdrawalStatement: ConsumerStatementBody,
    val modelForm: LocalTextBody,
    val contract: ConsumerContractBody?,
)

/** `ConsumerTextConsent`: the version of the text the person ticked. */
data class ConsumerTextConsent(
    @field:NotNull @field:Pattern(regexp = TEXT_VERSION) val textVersion: String? = null,
)

/** `WithdrawContractRequest`: the version of the statement shown and the person's name in it. */
data class WithdrawContractRequest(
    @field:NotNull @field:Pattern(regexp = TEXT_VERSION) val statementVersion: String? = null,
    @field:Size(max = 200) val consumerName: String? = null,
)

/** `PerformedLine`: how much of a single piece of work was done, in percent (a decimal string, 0 to 100). */
data class PerformedLineInput(
    @field:NotNull @field:Min(0) @field:Max(49) val index: Int? = null,
    @field:NotNull @field:Pattern(regexp = "^[0-9]{1,3}(\\.[0-9]{1,2})?$") val performedPercent: String? = null,
)

/** `SettleWithdrawalRequest`: one entry per line that waits for the firm. */
data class SettleWithdrawalRequest(
    @field:NotNull @field:Size(min = 1, max = 50) @field:Valid val lines: List<PerformedLineInput>? = null,
)

/** `ConsumerContractCopy`: the confirmation to keep, a plain text file. */
data class ConsumerContractCopyBody(
    val proposalId: UUID,
    val fileName: String,
    val mediaType: String,
    val document: String,
)
