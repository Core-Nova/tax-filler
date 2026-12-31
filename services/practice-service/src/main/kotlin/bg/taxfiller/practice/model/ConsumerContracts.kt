package bg.taxfiller.practice.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

// V44: a private person's contract with a firm, made online from a proposal (ЗЗП чл. 47, 49, 50, 52а, 55 [verify]). The
// legal constants come from configuration (`taxfiller.practice.consumer`), never from code.

/** The rules this environment applies `[verify]`: the days to withdraw and to pay back, their calendar, the VAT rate by year. */
data class ConsumerTerms(
    val withdrawalDays: Long,
    val refundDays: Long,
    val zone: ZoneId,
    /** First year of each standard VAT rate (percent), from the country's law, as `currency-since` has the currencies. */
    val vatRateSince: Map<Int, BigDecimal>,
) {
    fun vatRateOf(year: Int): BigDecimal =
        vatRateSince.filterKeys { it <= year }.maxByOrNull { it.key }?.value ?: error("no VAT rate is configured for $year")
}

/** One text in both languages. */
data class LocalText(
    val bg: String,
    val en: String,
)

/** A statement the person makes, with the version of its words. */
data class ConsumerStatement(
    val version: String,
    val text: LocalText,
)

/** How the price of a line is shared after an early start. */
object PriceBasis {
    /** A recurring service: by the time of its first period. */
    const val BY_TIME = "by_time"

    /** One piece of work (a return): by the part the firm says it had done. */
    const val BY_WORK = "by_work"

    /** Priced per hour, employee, return or as a percentage: the units done until the withdrawal, at the agreed price. */
    const val METERED = "metered"
}

/** One line of the proposal as the consumer is told it: prices with VAT ([gross]) beside the firm's own fee ([net]). */
data class ConsumerLine(
    val index: Int,
    val serviceKey: String,
    val name: String,
    val description: String?,
    val entityName: String?,
    val from: LocalDate?,
    val to: LocalDate?,
    val period: String?,
    val recurrence: String,
    val unit: String?,
    val basis: String,
    val net: BigDecimal,
    /** Null: the firm is not registered for VAT and charges none. */
    val vatRate: BigDecimal?,
    val gross: BigDecimal,
    val currency: String,
    /** The other terms of a price that depends on something (a percentage, a minimum, bands), in words; else null. */
    val priceTerms: LocalText?,
)

/** Everything the person is told before the order, as data; [ConsumerInformation] adds the full text. */
data class ConsumerFacts(
    val trader: FirmLegalDetails,
    val lines: List<ConsumerLine>,
    /** The sum with VAT, one period of each line; null when a line's price depends on a quantity or currencies differ. */
    val totalGross: BigDecimal?,
    val currency: String?,
    val withdrawalDays: Long,
    val refundDays: Long,
    val expressRequest: ConsumerStatement,
    val acknowledgement: ConsumerStatement,
    val withdrawalStatement: ConsumerStatement,
    val modelForm: LocalText,
)

/** The information shown before the order, frozen when the proposal was sent. [hash] covers both texts, as a power's text. */
data class ConsumerInformation(
    val id: UUID,
    val firmId: UUID,
    val proposalId: UUID,
    val version: String,
    val text: LocalText,
    val facts: ConsumerFacts,
    val createdAt: Instant,
) {
    val hash: String get() = sha256Hex("${text.bg}\n\n${text.en}")
}

/** The two statements that let work start within the withdrawal period, given together at the acceptance. */
data class EarlyStart(
    val requestVersion: String,
    val acknowledgementVersion: String,
)

/** What a line costs after a withdrawal: [payable] is null while the firm has not said how much was done, or for metered prices. */
data class SettledLine(
    val index: Int,
    val basis: String,
    val price: BigDecimal,
    val performedPercent: BigDecimal?,
    val payable: BigDecimal?,
)

/** The withdrawal as received: the first statement stands. */
data class ConsumerWithdrawal(
    val receivedAt: Instant,
    val by: String,
    val statementVersion: String,
    val consumerName: String,
    val lines: List<SettledLine>,
    val settledAt: Instant?,
) {
    /** The sum to pay, or null while a line waits for the firm or a price is metered. */
    val payable: BigDecimal? get() = if (lines.any { it.payable == null }) null else lines.mapNotNull { it.payable }.sumOf { it }

    /** What is not owed of the whole price: paid back when it was paid. */
    val notOwed: BigDecimal? get() = payable?.let { due -> lines.sumOf { it.price } - due }
}

/** A private person's contract with the firm, made from proposal [proposalId]. */
data class ConsumerContract(
    val proposalId: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val informationId: UUID,
    val concludedAt: Instant,
    val withdrawalEndsAt: Instant,
    val earlyStart: EarlyStart?,
    /** The earliest moment work may start: at once with [earlyStart], else when the withdrawal period has ended. */
    val startsAt: Instant,
    val startedAt: Instant?,
    val withdrawal: ConsumerWithdrawal?,
)

/** What the portal and the firm read: the information, and once accepted the contract with what may be done now. */
data class ConsumerView(
    val information: ConsumerInformation,
    val contract: ConsumerContract?,
    val lastDay: LocalDate?,
    val canWithdraw: Boolean,
    val refundBy: LocalDate?,
    /** The time the work may start from has come and the person did not withdraw before it. */
    val mayHaveStarted: Boolean,
)

/** What the consumer adds to an acceptance: the hash of the information shown and the early-start texts' versions, both or none. */
data class ConsumerAcceptance(
    val informationHash: String?,
    val requestVersion: String?,
    val acknowledgementVersion: String?,
)

/** The withdrawal statement as sent. */
data class ConsumerWithdrawCommand(
    val statementVersion: String?,
    val consumerName: String?,
)

/** The confirmation a consumer keeps: what was agreed, the information, the statements and any withdrawal, as plain text. */
data class ConsumerCopy(
    val proposalId: UUID,
    val fileName: String,
    val document: String,
)

/**
 * Whether a private person's contract still waits for its withdrawal period to end, for an entity and service: no
 * engagement of it may start by hand either.
 */
fun interface ConsumerHolds {
    fun held(
        firmId: UUID,
        entityId: UUID,
        serviceKey: String,
    ): Boolean

    companion object {
        val NONE = ConsumerHolds { _, _, _ -> false }
    }
}

/** 409 `consumer_information_missing`: sent to a private person before the information existed; the firm sends it again. */
class ConsumerInformationMissingException :
    ProblemException(HttpStatus.CONFLICT, "consumer_information_missing", "The firm has to send this proposal again")

/** 409 `withdrawal_period_over`: the statement arrived after the last day. */
class WithdrawalPeriodOverException :
    ProblemException(HttpStatus.CONFLICT, "withdrawal_period_over", "The withdrawal period of this contract has ended")

/** 409 `already_settled`: the firm said once how much was done; that stands. */
class AlreadySettledException : ProblemException(HttpStatus.CONFLICT, "already_settled", "This withdrawal is already settled")
