package bg.taxfiller.billing.model

import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Where a payment came from: recorded by a member, or reported by the payment provider's webhook. */
object PaymentSources {
    const val MANUAL = "manual"
    const val PROVIDER = "provider"
}

/** How a payment was made (the contract's `method`); a provider payment is `card`, a collection `direct_debit`. */
object PaymentMethods {
    const val CARD = "card"

    /** Only the provider reports it (a direct-debit collection, AF40); a member records the others. */
    const val DIRECT_DEBIT = "direct_debit"
    val ALL = setOf("bank_transfer", "cash", CARD, "other")
}

/** One payment of an issued invoice, in the invoice's currency. [reference] is a bank or provider reference, never card data. */
data class Payment(
    val id: UUID,
    val firmId: UUID,
    val clientId: UUID,
    val invoiceId: UUID,
    val amount: BigDecimal,
    val currency: String,
    val paidOn: LocalDate,
    val method: String,
    val source: String,
    val reference: String?,
    val recordedBy: String,
    val createdAt: Instant,
)

/** A payment a member records by hand (`PaymentInput`). */
data class PaymentEntry(
    val amount: BigDecimal,
    val currency: String,
    val paidOn: LocalDate,
    val method: String,
    val reference: String?,
)

/** The payments list query: the contract's `client` and `invoice` filters and the page. */
data class PaymentQuery(
    val client: UUID? = null,
    val invoice: UUID? = null,
    val limit: Int = RecordQuery.DEFAULT_LIMIT,
    val cursor: String? = null,
)

data class PaymentPageView(
    val items: List<Payment>,
    val nextCursor: String?,
)

/** A checkout opened with the payment provider for what was open on an invoice. */
data class Checkout(
    val id: UUID,
    val firmId: UUID,
    val invoiceId: UUID,
    val clientId: UUID,
    val provider: String,
    val providerRef: String,
    val amount: BigDecimal,
    val currency: String,
    val checkoutUrl: String,
    val status: String,
    val openedBy: String,
    val createdAt: Instant,
) {
    companion object {
        const val OPEN = "open"
        const val PAID = "paid"
    }
}

/** Where to pay and how much (the contract's `CheckoutLink`). */
data class CheckoutLinkView(
    val amount: BigDecimal,
    val currency: String,
    val checkoutUrl: String,
)

/**
 * What the service asks the provider to collect: [checkoutId] comes back in the webhook; [reference] is the invoice
 * number (or the plan key of a person's plan, V31). [returnUrl] is where the provider's page sends the payer back to
 * when it is done (null: the provider's own default).
 */
data class CheckoutRequest(
    val checkoutId: UUID,
    val amount: BigDecimal,
    val currency: String,
    val reference: String,
    val returnUrl: String? = null,
)

/**
 * A refund of (part of) a payment the provider took (AX10, V31): [paymentRef] is the provider's reference of that
 * payment (a checkout's or a charge's), [amount] and [currency] what goes back, [idempotencyKey] makes a repeated ask
 * answer the first refund.
 */
data class ProviderRefundRequest(
    val idempotencyKey: UUID,
    val paymentRef: String,
    val amount: BigDecimal,
    val currency: String,
)

/** The provider's answer to a refund: its reference and [outcome] (with the provider's [failureCode] when it failed). */
data class ProviderRefundResult(
    val providerRef: String,
    val outcome: String,
    val failureCode: String? = null,
) {
    val succeeded: Boolean get() = outcome == SUCCEEDED

    companion object {
        const val SUCCEEDED = "succeeded"
        const val FAILED = "failed"
    }
}

/** The provider's checkout: its own reference and the page the payer is sent to. */
data class CheckoutStart(
    val providerRef: String,
    val url: String,
)

/**
 * A provider event as its adapter reads it, by what it names: a checkout ([CheckoutNotice]), a method being saved
 * ([SetupNotice]) or a payment with a saved method ([ChargeNotice]).
 */
sealed interface ProviderNotice {
    val eventId: String
    val type: String

    companion object {
        /** A checkout was paid: the only checkout event that records a payment. */
        const val SUCCEEDED = "payment.succeeded"
        const val SETUP_SUCCEEDED = "setup.succeeded"
        const val SETUP_FAILED = "setup.failed"
        const val CHARGE_SUCCEEDED = "charge.succeeded"
        const val CHARGE_FAILED = "charge.failed"
    }
}

/** A checkout's event: only [ProviderNotice.SUCCEEDED] records a payment. */
data class CheckoutNotice(
    override val eventId: String,
    override val type: String,
    val checkoutId: UUID,
    val amount: BigDecimal,
    val currency: String,
    val paidAt: Instant,
) : ProviderNotice

/** A method's setup: [setupId] is our method id; [details] come with `setup.succeeded`. */
data class SetupNotice(
    override val eventId: String,
    override val type: String,
    val setupId: UUID,
    val details: MethodDetails?,
) : ProviderNotice

/** A charge's or collection's outcome: [chargeId] is our attempt id; [failureCode] comes with `charge.failed`. */
data class ChargeNotice(
    override val eventId: String,
    override val type: String,
    val chargeId: UUID,
    val at: Instant,
    val failureCode: String?,
) : ProviderNotice

/**
 * A payment service provider: opens hosted checkouts (card data never reaches this service), checks the signature of
 * its webhook calls and reads their bodies. No real provider is wired yet; development and tests use the fake one.
 */
interface PaymentProvider {
    /** The `{provider}` of the webhook path. */
    val name: String

    /** Opens a checkout; [ProviderUnavailableException] when the provider cannot be reached. */
    fun startCheckout(request: CheckoutRequest): CheckoutStart

    /** Opens the hosted page that saves a card or a direct-debit mandate (AF40); [ProviderUnavailableException] as above. */
    fun startSetup(request: SetupRequest): SetupStart

    /**
     * Asks for and confirms an off-session payment with a saved method (a card charge or a direct-debit collection).
     * The answer is the provider's reference and its first word: [ChargeResult.PENDING] (the outcome comes through the
     * webhook), [ChargeResult.DECLINED] at once (with a failure code; no notice follows) or
     * [ChargeResult.ACTION_REQUIRED] (the customer must finish a step on [ChargeResult.actionUrl], e.g. 3-D Secure; the
     * outcome then comes through the webhook). [ProviderUnavailableException] as above.
     */
    fun charge(request: ChargeRequest): ChargeResult

    /** Tells the provider a saved method is no longer used (the token is forgotten here either way). */
    fun detach(providerToken: String)

    /**
     * Pays (part of) a payment it took back to the payer (AX10, V31), by the means the payer used; the same
     * idempotency key again answers the first refund. [ProviderUnavailableException] when it cannot be reached.
     */
    fun refund(request: ProviderRefundRequest): ProviderRefundResult

    /** Whether [signature] is the provider's over [timestamp] and the exact [body]. */
    fun signatureValid(
        timestamp: String,
        body: ByteArray,
        signature: String?,
    ): Boolean

    /** The event in [body]; [ValidationFailedException] when it cannot be read. */
    fun read(body: ByteArray): ProviderNotice
}

/**
 * The provider's first answer to a charge (OP14): its [providerRef], the [outcome] and, by outcome, the provider's
 * [failureCode] (declined) or the page the customer finishes the payment on ([actionUrl], action required).
 */
data class ChargeResult(
    val providerRef: String,
    val outcome: String,
    val failureCode: String? = null,
    val actionUrl: String? = null,
) {
    companion object {
        const val PENDING = "pending"
        const val DECLINED = "declined"
        const val ACTION_REQUIRED = "action_required"

        fun pending(providerRef: String) = ChargeResult(providerRef, PENDING)
    }
}

/**
 * A provider that sends its webhook notices from inside this process (the sandbox, OP14): the notices waiting to be
 * delivered to the webhook, signed at the moment they are taken, as a provider signs each delivery.
 */
interface InProcessNotices {
    /** Up to [max] waiting notices, each signed now; they leave the queue. */
    fun drain(max: Int): List<OutgoingNotice>

    /** A notice the webhook did not take goes back to the queue (until its tries run out). */
    fun requeue(notice: OutgoingNotice)
}

/**
 * What a provider's hosted checkout page does, for a provider that runs in this process (the sandbox, V31): the
 * checkout as it was asked for, and the payer paying on it (the provider's `payment.succeeded` notice follows).
 */
interface HostedCheckouts {
    fun checkout(checkoutId: UUID): CheckoutRequest?

    fun completeCheckout(checkoutId: UUID)
}

/** One delivery of an in-process notice: the signed [call], the notice [type] (for logs; never the body) and its [tries]. */
class OutgoingNotice(
    val call: WebhookCall,
    val type: String,
    val tries: Int,
)

/** The providers this service knows, by name. */
class PaymentProviders(
    providers: List<PaymentProvider>,
) {
    private val byName = providers.associateBy { it.name }

    fun of(name: String): PaymentProvider? = byName[name]

    /** The provider portal checkouts go to (the first configured). */
    fun default(): PaymentProvider = byName.values.first()

    /** The names of the known providers (the webhook of any other answers 404). */
    fun names(): Set<String> = byName.keys
}

/** One webhook call as received: nothing of the body is read before its size and signature pass. */
class WebhookCall(
    val provider: String,
    val signature: String?,
    val timestamp: String?,
    val body: ByteArray,
)

/**
 * The firm's billing settings. [paymentTermDays] gives a due date to invoices issued without one, [overdueDays] is how
 * long after the due date an unpaid invoice becomes overdue, [pauseOnOverdue] asks work-service to pause the client's
 * new work then, [firstInvoiceNumber] starts the firm's number series `[verify]`. [seriesStarted] is read only.
 */
data class BillingSettings(
    val paymentTermDays: Int,
    val pauseOnOverdue: Boolean,
    val overdueDays: Int,
    val firstInvoiceNumber: Long,
    val seriesStarted: Boolean = false,
    /** `[verify]` Days between a direct-debit collection's pre-notification and the collection (AF40). */
    val debitNoticeDays: Int = DEFAULT_DEBIT_NOTICE_DAYS,
    /** The firm's own details, copied onto each document it issues (V50). */
    val issuer: FirmDetails = FirmDetails(),
    /** Whether the firm is registered for VAT; null: not stated, and nothing is issued until it is. */
    val vatRegistered: Boolean? = null,
    /** The ground written on lines without VAT of a firm that is not registered, when a line names none. */
    val noVatReason: String? = null,
) {
    companion object {
        /** `[verify]` The SEPA rulebook's 14 calendar days unless agreed otherwise. */
        const val DEFAULT_DEBIT_NOTICE_DAYS = 14
    }
}

/** Who the firm is on its invoices: what ЗДДС чл. 114, ал. 1, т. 4 asks of the supplier; null: not stated yet. */
data class FirmDetails(
    val name: String? = null,
    val address: String? = null,
    val identificationNumber: String? = null,
    val vatNumber: String? = null,
)

/** A `PUT /v1/settings`: fields left null keep their value; [issuer] replaces all its details; an empty [noVatReason] clears it. */
data class SettingsChange(
    val paymentTermDays: Int? = null,
    val pauseOnOverdue: Boolean? = null,
    val overdueDays: Int? = null,
    val firstInvoiceNumber: Long? = null,
    val debitNoticeDays: Int? = null,
    val issuer: FirmDetails? = null,
    val vatRegistered: Boolean? = null,
    val noVatReason: String? = null,
)

/** An unpaid invoice the overdue sweep found, by firm. */
data class SweptInvoice(
    val firmId: UUID,
    val id: UUID,
)

/** One portal access of a contact: its client group and the entities it names (all of the group's when empty). */
data class PortalGrantView(
    val clientId: UUID,
    val entityIds: Set<String>,
) {
    /** Whether the access covers a record of [entityId] (a record of no entity is the group's). */
    fun covers(entityId: String?): Boolean = entityIds.isEmpty() || entityId == null || entityId in entityIds
}
