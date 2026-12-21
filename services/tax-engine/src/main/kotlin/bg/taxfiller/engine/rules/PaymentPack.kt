package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import java.time.LocalDate

/** When the tax of the return is due: the date of the yearly deadline [deadline] of the pack's `deadlines.yaml`. */
data class PaymentDue(
    val deadline: String,
)

/**
 * An optional discount on the tax to pay (AF60): its [rate] and [cap] are keys of the pack's `parameters.yaml` (the
 * numbers live there with their article and `provisional` mark, read through the country adapter), [until] is the last
 * day of it counted from the end of the tax year, [condition] says in plain words what earns it.
 */
data class PaymentDiscount(
    val rate: String,
    val cap: String? = null,
    val until: DueRule,
    val condition: LocalText,
)

/** What the tax authority pays back and how, in plain words. */
data class PaymentRefund(
    val text: LocalText,
)

/**
 * How the tax of the annual return is paid (AF60): to whom ([payee]), the account ([iban]; a placeholder until checked),
 * the payment code, when, an optional discount and the refund text. [verify] true: not checked against the primary
 * source (every BG value today).
 */
data class AnnualReturnPayment(
    val payee: LocalText,
    val iban: String,
    val paymentCode: String,
    val due: PaymentDue,
    val discount: PaymentDiscount? = null,
    val refund: PaymentRefund,
    val verify: Boolean = true,
)

/**
 * `rulepacks/<country>/<year>/payment.yaml` (AF60): payment details of the year's return. Optional per pack: a pack
 * without the file answers 404 `payment_not_defined`. Checked when loaded: account and code shapes, a known yearly
 * deadline, a discount day that exists and plain texts (no placeholders, no amounts, [PlainText]).
 */
data class PaymentPack(
    val annualReturn: AnnualReturnPayment,
) {
    /** Every text with its path, for the language check of the pack (CY19). */
    fun texts(): List<Pair<String, LocalText>> =
        listOfNotNull(
            "annualReturn.payee" to annualReturn.payee,
            "annualReturn.refund.text" to annualReturn.refund.text,
            annualReturn.discount?.let { "annualReturn.discount.condition" to it.condition },
        )

    /** The due date of the return in [deadlines] (the yearly rule [PaymentDue.deadline]). */
    fun dueDate(deadlines: DeadlinePack): LocalDate {
        val name = annualReturn.due.deadline
        val rule =
            deadlines.deadlines.firstOrNull { it.key == name } ?: throw IllegalArgumentException("payment.yaml: unknown deadline '$name'")
        require(rule.period == DeadlinePack.YEAR) { "payment.yaml: deadline '$name' is not a yearly one" }
        return DeadlineCalendar.occurrencesOf(rule, deadlines.taxYear).single().due
    }

    /** The last day of the discount in [taxYear]; null without a discount. */
    fun discountUntil(taxYear: Int): LocalDate? =
        annualReturn.discount?.let { DeadlineCalendar.afterYearEnd(it.until, taxYear, "payment.yaml discount until") }

    /** Fails with the reasons when anything is wrong; [deadlines] is the same pack's `deadlines.yaml`. */
    fun validate(
        deadlines: DeadlinePack,
        taxYear: Int,
    ) {
        val a = annualReturn
        require(IBAN.matches(a.iban)) { "payment.yaml: iban is not an IBAN shape (two letters, two digits, up to 30 letters or digits)" }
        require(PAYMENT_CODE.matches(a.paymentCode)) { "payment.yaml: paymentCode must be 1 to 12 letters or digits" }
        dueDate(deadlines)
        a.discount?.let { d ->
            require(d.rate.isNotBlank() && d.cap?.isNotBlank() != false) { "payment.yaml: discount names its parameters" }
            DeadlinePack.checkDue("payment.yaml discount until", d.until)
            discountUntil(taxYear)
        }
        val problems = texts().flatMap { (path, text) -> PlainText.problems(path, text) }
        require(problems.isEmpty()) { "payment.yaml: ${problems.joinToString("; ")}" }
    }

    companion object {
        const val FILE = "payment.yaml"
        private val IBAN = Regex("^[A-Z]{2}[0-9]{2}[A-Z0-9]{1,30}$")
        private val PAYMENT_CODE = Regex("^[A-Za-z0-9]{1,12}$")
        private val mapper = ObjectMapper().registerKotlinModule().registerModule(LocalTextJson.module)

        /** Whether the pack has a `payment.yaml`. */
        fun exists(key: JurisdictionKey): Boolean = PaymentPack::class.java.getResource(key.file(FILE)) != null

        /** Reads `payment.yaml` of [key]; the caller validates it against the pack's deadlines. */
        fun load(key: JurisdictionKey): PaymentPack {
            val stream =
                PaymentPack::class.java.getResourceAsStream(key.file(FILE))
                    ?: throw IllegalArgumentException("no payment.yaml for $key")
            return parse(stream.use { it.reader(Charsets.UTF_8).readText() })
        }

        /** Builds a pack from YAML text (also used by tests with a deliberately bad file). */
        fun parse(yaml: String): PaymentPack {
            val tree: Any =
                org.yaml.snakeyaml
                    .Yaml()
                    .load(yaml)
            return mapper.convertValue(tree, PaymentPack::class.java)
        }
    }
}
