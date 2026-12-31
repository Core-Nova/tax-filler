package bg.taxfiller.billing.config

import org.springframework.boot.context.properties.ConfigurationProperties
import java.time.ZoneId

/**
 * `taxfiller.billing`: NATS, the consumers, practice-service's address, the outbox relay, the invoice rules (`[verify]`
 * VAT rates, the payment term), the payment provider and its webhook, the overdue sweep and the flags this environment
 * turns on.
 */
@ConfigurationProperties("taxfiller.billing")
data class BillingProperties(
    val natsUrl: String = "nats://localhost:4222",
    /** The durable consumers (identity members, practice access); tests switch them off and call the listeners. */
    val consumersEnabled: Boolean = true,
    /** practice-service, read with the caller's token for the fee of an engagement an invoice line names. */
    val practiceUrl: String = "http://localhost:8091",
    /** document-service, read with the partner's token for the firm's own bank statement (AF41c statement matching). */
    val documentUrl: String = "http://localhost:8085",
    val outbox: Outbox = Outbox(),
    val invoices: Invoices = Invoices(),
    val payments: Payments = Payments(),
    val sweep: Sweep = Sweep(),
    val reminders: Reminders = Reminders(),
    val directDebit: DirectDebit = DirectDebit(),
    /** identity-service, asked who belongs to a workspace (`GET /v1/workspaces/{id}` with the caller's token). */
    val identityUrl: String = "http://localhost:8081",
    val slots: Slots = Slots(),
    val flags: Flags = Flags(),
    /** First year of each currency of invoices and extra work, from the country's packs' `pack.yaml` (CY06). */
    val currencySince: Map<Int, String> = emptyMap(),
    /** Units of each former currency for one unit of the currency after it in [currencySince] (V50), e.g. BGN per EUR. */
    val fixedRates: Map<String, String> = emptyMap(),
    val plans: Plans = Plans(),
    val erasure: Erasure = Erasure(),
) {
    /**
     * V48 `[verify]`: how many years after the year of its newest invoice a client group's invoices are kept while the firm
     * is a customer (чл. 12 ЗСч, чл. 38 ДОПК), in whose calendar.
     */
    data class Erasure(
        val invoiceYears: Long = 10,
        val zone: ZoneId = ZoneId.of("Europe/Sofia"),
    )

    /**
     * A person's paid plans and the right of withdrawal (V14, V31, flag `billing.withdrawal`). The plans are data until
     * the platform's product catalogue exists; the withdrawal values are `[verify]` against ЗЗП чл. 50, 52а, 55, 57.
     */
    data class Plans(
        /**
         * Plans on offer by key (V31, checked at start-up by `PlanCatalogueLoader`): the price (a decimal above 0, at
         * most 2 places) in [Plan.currency] (one of `currency-since`; the plan is offered only in the years of that
         * currency), the term it covers and the version of the plan's terms. Empty: nothing is on offer.
         */
        val catalogue: Map<String, Plan> = emptyMap(),
        val withdrawal: Withdrawal = Withdrawal(),
        /**
         * V31: the payment provider plan purchases are paid through (`sandbox`, `fake`, a real one once chosen). Empty
         * (the default): no payment is taken here, purchases carry no payment and refunds are paid back by hand.
         */
        val paymentProvider: String = "",
        /** V31: where the provider's checkout page sends the person back to (the account page of the app). */
        val returnUrl: String = "http://localhost:8082/account",
        /** V42: who sells the plans, shown at the checkout and written on every confirmation; needed with any plan. */
        val trader: Trader = Trader(),
    ) {
        data class Plan(
            val price: String = "",
            val currency: String = "",
            val termDays: Long = 365,
            val termsVersion: String = "",
            /** V42: `term` or `one_return` (`PlanType`): what the plan's full performance is. */
            val type: String = "",
            /** V42: must say `ends`: the service has no renewal, so a plan that renews cannot be sold. */
            val renewal: String = "",
            /** V42: what a buyer is told, by language; `bg` and `en` are both needed. */
            val texts: Map<String, Texts> = emptyMap(),
        )

        /** One language of a plan: its name, what is included, the VAT statement, the end and the plan's own terms. */
        data class Texts(
            val name: String = "",
            val includes: List<String> = emptyList(),
            val vatStatement: String = "",
            val termStatement: String = "",
            val terms: String = "",
        )

        data class Trader(
            val name: String = "",
            val address: String = "",
            val registrationNumber: String = "",
            val email: String = "",
            val phone: String = "",
            /** Only when the trader is registered for VAT. */
            val vatNumber: String = "",
        )

        /** `[verify]`: the period in days, the calendar's zone and the versions of the texts a person can be shown. */
        data class Withdrawal(
            val periodDays: Long = 14,
            val zone: String = "Europe/Sofia",
            val requestVersions: List<String> = emptyList(),
            val acknowledgementVersions: List<String> = emptyList(),
            val statementVersions: List<String> = emptyList(),
        )
    }

    /** The payment provider portal checkouts go to and its webhook (`/v1/webhooks/payments/{provider}`). */
    data class Payments(
        /**
         * The provider of new checkouts, saved methods and charges: `fake` (no money moves; outcomes only from notices
         * a test sends) or `sandbox` (OP14: a provider's test mode in this process, outcomes by test token). No real
         * provider exists until the owner chooses one.
         */
        val provider: String = "fake",
        /** Where the sandbox's page for the customer's extra step (3-D Secure) would live (development only, OP14). */
        val sandboxActionUrl: String = "https://pay.taxfiller.localhost/action",
        /** Where the sandbox's checkout pages live; empty: [fakeCheckoutUrl] (development only). */
        val sandboxCheckoutUrl: String = "",
        /**
         * Whether the service serves the sandbox's checkout page itself (`/v1/sandbox/checkout/{id}`, a page with a test
         * "pay" and "cancel"): development and browser tests only, with the sandbox provider; never in production.
         */
        val sandboxPages: Boolean = false,
        /** How often the sandbox's waiting notices are posted to the webhook. */
        val sandboxDeliveryMs: Long = 1000,
        /** Whether a timer posts the sandbox's notices; tests switch it off and deliver them themselves. */
        val sandboxAutoDeliver: Boolean = true,
        /** Where the fake provider's checkout pages live (development only). */
        val fakeCheckoutUrl: String = "https://pay.taxfiller.localhost/checkout",
        /** Where the fake provider's pages that save a card or a direct-debit mandate live (development only, AF40). */
        val fakeSetupUrl: String = "https://pay.taxfiller.localhost/setup",
        /** HMAC-SHA256 key shared with the provider (`X-Signature`). Empty refuses every webhook call. Never logged. */
        val webhookSecret: String = "",
        /** The largest webhook body taken (64 KiB). */
        val maxBytes: Int = 65_536,
        /** How far the provider's `X-Timestamp` may be from our clock. */
        val maxSkewSeconds: Long = 300,
        /** How long an open checkout of the same invoice and amount is handed out again. */
        val checkoutReuseMinutes: Long = 30,
    )

    /** The direct-debit sweep (AF40): how often it runs and how many firms one pass takes. Runs with the overdue sweep. */
    data class DirectDebit(
        val intervalMs: Long = 3_600_000,
        val batchSize: Int = 100,
    )

    /** Client slots (AC08): how long the cached counter and a confirmed workspace membership are trusted. */
    data class Slots(
        val counterTtlSeconds: Long = 30,
        val membershipTtlSeconds: Long = 60,
    )

    /**
     * How often one invoice may be reminded of (AX10): at least [minIntervalHours] after the last reminder and at most
     * [maxPerPeriod] in any rolling [periodDays] days. Manual and automatic reminders count together.
     */
    data class Reminders(
        val minIntervalHours: Long = 24,
        val maxPerPeriod: Int = 5,
        val periodDays: Long = 30,
    )

    /** The overdue sweep; tests switch the timer off and call the service. */
    data class Sweep(
        val enabled: Boolean = true,
        val intervalMs: Long = 3_600_000,
        val batchSize: Int = 100,
    )

    /** `[verify]` against ЗДДС: the VAT rates a line may carry (percent) and the default; the days from issue to due. */
    data class Invoices(
        val vatRates: List<String> = listOf("20", "0"),
        val defaultVatRate: String = "20",
        val paymentTermDays: Long = 14,
        /** ЗДДС чл. 113, ал. 4: days from the tax event to the issue before the warning `issued_late` (V50). */
        val issueWithinDays: Long = 5,
        /** How many months before the billed period a tax event date is still taken for one (a check against typing errors). */
        val taxEventMonthsBefore: Long = 12,
    )

    data class Outbox(
        /** On by default; tests switch it off and run the relay themselves. */
        val relayEnabled: Boolean = true,
        val intervalMs: Long = 2000,
        val batchSize: Int = 50,
        val baseBackoffSeconds: Long = 5,
        val maxBackoffSeconds: Long = 900,
        val retentionDays: Long = 7,
    )

    data class Flags(
        /** Flag keys switched on for everyone in this environment; every other flag keeps its registry default. */
        val enabled: List<String> = emptyList(),
        val environment: String = "local",
    )
}
