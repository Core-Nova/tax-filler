package bg.taxfiller.billing.model

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.math.BigDecimal
import java.util.UUID

/**
 * The contract shape of each record type's `data`: checks a merged edit against the type's `*Data` schema and returns
 * it normalised (known fields only, nulls left out). Throws [ValidationFailedException].
 */
fun interface RecordDataShape {
    fun normalise(
        type: String,
        data: JsonNode,
    ): ObjectNode
}

/** The active firm (`ws`) of the request being served, for code that runs before the handler (the record loader). */
fun interface ActiveFirmSource {
    fun current(): UUID?
}

/** The bearer token of the request being served (to read practice-service as the caller), or null outside a request. */
fun interface BearerTokenSource {
    fun current(): String?
}

/** Feature flags read through the shared flag client (libs/flags). [firmId] is the targeting key, [roles] the firm roles. */
fun interface FeatureFlags {
    fun enabled(
        key: String,
        firmId: String?,
        roles: Set<String>,
    ): Boolean

    companion object {
        /** The flag the whole module sits behind; off, every `/v1` route answers 404. */
        const val BILLING = "firm.billing"

        /** AC08: the client slots routes (under `/v1/workspaces`); off, they answer 404. The case events are always recorded. */
        const val SLOTS = "accountant.slots"

        /** AF40: saved cards of a client group and payments with them; off, those portal routes answer 404. */
        const val SAVED_METHODS = "billing.saved_methods"

        /** AF40: direct-debit mandates and collections on the due date; off, no mandate is saved and none is collected. */
        const val DIRECT_DEBIT = "billing.direct_debit"

        /** AF41c: the firm's own statement lines matched to its invoices; off, the event is not taken and the routes answer 404. */
        const val STATEMENT_MATCHING = "billing.statement_matching"

        /** AF61: a firm invoice's issue notice to the client's contacts with `pay`; off, nothing is sent. Key: the firm. */
        const val INVOICE_NOTICE = "billing.invoice_notice"

        /** V14: a person's paid plans and the withdrawal function; off, the `/v1/plan-purchases` routes answer 404. Key: the account. */
        const val WITHDRAWAL = "billing.withdrawal"
    }
}

/** An engagement's fee as practice-service holds it: the service it is for, the amount and its currency code. */
data class EngagementFee(
    val serviceKey: String?,
    val amount: BigDecimal,
    val currency: String,
)

/**
 * Reads the fee of an engagement from practice-service, as the caller (their token), so practice decides with its own
 * rules. Null when the caller may not read it or it does not exist; [PracticeUnavailableException] when practice-service
 * cannot be reached.
 */
fun interface EngagementFees {
    fun feeOf(
        engagementId: UUID,
        bearerToken: String?,
    ): EngagementFee?
}

/**
 * The invoice rules the service applies from config: the VAT rates a line may carry and the one it gets by default
 * (`[verify]` against ЗДДС), and the days from issue to due when a draft names no due date (a product default).
 */
data class InvoicePolicy(
    val vatRates: Set<BigDecimal>,
    val defaultVatRate: BigDecimal,
    val paymentTermDays: Long,
    /** ЗДДС чл. 113, ал. 4: days from the tax event to the issue; a later document gets the warning `issued_late` (V50). */
    val issueWithinDays: Long = 5,
    /** How many months before the billed period a tax event may lie; earlier is taken for a mistyped date (not a rule of law). */
    val taxEventMonthsBefore: Long = 12,
) {
    init {
        require(vatRates.any { it.compareTo(defaultVatRate) == 0 }) { "the default VAT rate must be one of the rates" }
    }

    /** The configured rate equal to [rate] (`20` and `20.00` are the same rate), or null when it is not offered. */
    fun rateOf(rate: BigDecimal): BigDecimal? = vatRates.firstOrNull { it.compareTo(rate) == 0 }
}

/** The firm's billing settings as the invoice rules need them (the stored ones, else the defaults). */
fun interface FirmSettings {
    fun of(firmId: UUID): BillingSettings
}
