package bg.taxfiller.billing.config

import bg.taxfiller.billing.client.FakePages
import bg.taxfiller.billing.client.FakePaymentProvider
import bg.taxfiller.billing.client.HmacWebhookSignature
import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.event.DebitSweepScheduler
import bg.taxfiller.billing.event.SweepScheduler
import bg.taxfiller.billing.mapper.PaymentDtoMapper
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.InvoicePolicy
import bg.taxfiller.billing.model.PaymentProviders
import bg.taxfiller.billing.repository.JdbcInvoiceNumberSeries
import bg.taxfiller.billing.repository.JdbcPaymentRepository
import bg.taxfiller.billing.repository.JdbcPortalRepository
import bg.taxfiller.billing.repository.JdbcRecordRepository
import bg.taxfiller.billing.repository.JdbcSettingsRepository
import bg.taxfiller.billing.service.BillingSettingsService
import bg.taxfiller.billing.service.DirectDebitSweepService
import bg.taxfiller.billing.service.FirmTransactions
import bg.taxfiller.billing.service.InvoiceSettlement
import bg.taxfiller.billing.service.InvoiceTotalsService
import bg.taxfiller.billing.service.OverdueParts
import bg.taxfiller.billing.service.OverdueSweepService
import bg.taxfiller.billing.service.PaymentParts
import bg.taxfiller.billing.service.PaymentService
import bg.taxfiller.billing.service.PaymentWebhookService
import bg.taxfiller.billing.service.PortalInvoiceService
import bg.taxfiller.billing.service.PortalParts
import bg.taxfiller.billing.service.RecordCore
import bg.taxfiller.billing.service.RecordStore
import bg.taxfiller.billing.service.SavedMethodNotices
import bg.taxfiller.billing.service.WebhookParts
import bg.taxfiller.billing.service.WebhookSettings
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import java.time.Clock
import java.time.Duration

/**
 * Wiring of slice B: payments and their settlement, the portal's invoices and checkout, the payment provider and its
 * webhook, the firm's settings and the overdue sweep.
 */
@Configuration
class PaymentConfig {
    @Bean
    fun paymentRepository(jdbc: JdbcClient): JdbcPaymentRepository = JdbcPaymentRepository(jdbc)

    @Bean
    fun portalRepository(jdbc: JdbcClient): JdbcPortalRepository = JdbcPortalRepository(jdbc)

    @Bean
    fun settingsRepository(jdbc: JdbcClient): JdbcSettingsRepository = JdbcSettingsRepository(jdbc)

    @Bean
    fun billingSettingsService(
        settings: JdbcSettingsRepository,
        jdbc: JdbcClient,
        transactions: FirmTransactions,
        policy: InvoicePolicy,
        clock: Clock,
    ): BillingSettingsService = BillingSettingsService(settings, JdbcInvoiceNumberSeries(jdbc), transactions, policy, clock)

    /** The providers by name: the fake one (no money moves) until a real provider is chosen. */
    @Bean
    fun paymentProviders(
        props: BillingProperties,
        json: ObjectMapper,
    ): PaymentProviders {
        val pages = FakePages(props.payments.fakeCheckoutUrl, props.payments.fakeSetupUrl)
        val fake = FakePaymentProvider(pages, HmacWebhookSignature(props.payments.webhookSecret), json)
        require(props.payments.provider == fake.name) { "unknown payment provider '${props.payments.provider}'" }
        return PaymentProviders(listOf(fake))
    }

    @Bean
    fun invoiceSettlement(
        store: RecordStore,
        payments: JdbcPaymentRepository,
        events: BillingEventRecorder,
        clock: Clock,
    ): InvoiceSettlement = InvoiceSettlement(store, payments, events, clock)

    @Bean
    fun paymentParts(
        settlement: InvoiceSettlement,
        payments: JdbcPaymentRepository,
        portal: JdbcPortalRepository,
        events: BillingEventRecorder,
        json: ObjectMapper,
    ): PaymentParts = PaymentParts(settlement, payments, portal, events, json)

    @Bean
    fun paymentService(
        core: RecordCore,
        parts: PaymentParts,
    ): PaymentService = PaymentService(core, parts)

    @Bean
    fun portalParts(
        guard: PermissionGuard,
        portal: JdbcPortalRepository,
        payments: JdbcPaymentRepository,
        providers: PaymentProviders,
        props: BillingProperties,
    ): PortalParts = PortalParts(guard, portal, portal, payments, providers, Duration.ofMinutes(props.payments.checkoutReuseMinutes))

    @Bean
    fun portalInvoiceService(
        core: RecordCore,
        settlement: InvoiceSettlement,
        parts: PortalParts,
    ): PortalInvoiceService = PortalInvoiceService(core, settlement, parts)

    @Bean
    fun webhookParts(
        providers: PaymentProviders,
        payments: JdbcPaymentRepository,
        settlement: InvoiceSettlement,
        flags: FeatureFlags,
        saved: SavedMethodNotices,
    ): WebhookParts = WebhookParts(providers, payments, payments, settlement, flags, saved)

    @Bean
    fun paymentWebhookService(
        core: RecordCore,
        parts: WebhookParts,
        props: BillingProperties,
    ): PaymentWebhookService =
        PaymentWebhookService(core, parts, WebhookSettings(props.payments.maxBytes, Duration.ofSeconds(props.payments.maxSkewSeconds)))

    @Bean
    fun overdueSweepService(
        core: RecordCore,
        settings: JdbcSettingsRepository,
        firmSettings: BillingSettingsService,
        portal: JdbcPortalRepository,
        events: BillingEventRecorder,
    ): OverdueSweepService = OverdueSweepService(core, OverdueParts(settings, firmSettings, portal, events))

    @Bean
    fun invoiceTotalsService(
        reader: JdbcRecordRepository,
        transactions: FirmTransactions,
    ): InvoiceTotalsService = InvoiceTotalsService(reader, transactions)

    @Bean
    fun paymentDtoMapper(): PaymentDtoMapper = PaymentDtoMapper()
}

/** The overdue sweep on a timer; only when `taxfiller.billing.sweep.enabled` is true (the default). */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.billing.sweep", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class SweepSchedulingConfig {
    @Bean
    fun sweepScheduler(
        overdue: OverdueSweepService,
        props: BillingProperties,
    ): SweepScheduler = SweepScheduler(overdue, props.sweep.batchSize)

    @Bean
    fun debitSweepScheduler(
        debits: DirectDebitSweepService,
        props: BillingProperties,
    ): DebitSweepScheduler = DebitSweepScheduler(debits, props.directDebit.batchSize)
}
