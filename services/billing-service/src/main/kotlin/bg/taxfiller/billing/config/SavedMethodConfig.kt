package bg.taxfiller.billing.config

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.mapper.SavedMethodDtoMapper
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.PaymentProviders
import bg.taxfiller.billing.repository.JdbcPaymentRepository
import bg.taxfiller.billing.repository.JdbcPortalRepository
import bg.taxfiller.billing.repository.JdbcSavedMethodRepository
import bg.taxfiller.billing.service.AttemptOutcomes
import bg.taxfiller.billing.service.BillingSettingsService
import bg.taxfiller.billing.service.DebitParts
import bg.taxfiller.billing.service.DirectDebitSweepService
import bg.taxfiller.billing.service.InvoiceSettlement
import bg.taxfiller.billing.service.NoticeParts
import bg.taxfiller.billing.service.PortalInvoiceService
import bg.taxfiller.billing.service.RecordCore
import bg.taxfiller.billing.service.SavedMethodCharges
import bg.taxfiller.billing.service.SavedMethodNotices
import bg.taxfiller.billing.service.SavedMethodParts
import bg.taxfiller.billing.service.SavedMethodService
import bg.taxfiller.web.authz.PermissionGuard
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient

/** Wiring of AF40: saved payment methods, charges with them, their webhook notices and the direct-debit sweep. */
@Configuration
class SavedMethodConfig {
    @Bean
    fun savedMethodRepository(jdbc: JdbcClient): JdbcSavedMethodRepository = JdbcSavedMethodRepository(jdbc)

    @Bean
    fun savedMethodParts(
        guard: PermissionGuard,
        portal: JdbcPortalRepository,
        saved: JdbcSavedMethodRepository,
        providers: PaymentProviders,
        flags: FeatureFlags,
    ): SavedMethodParts = SavedMethodParts(guard, portal, saved, saved, providers, flags)

    @Bean
    fun savedMethodService(
        core: RecordCore,
        parts: SavedMethodParts,
    ): SavedMethodService = SavedMethodService(core, parts)

    @Bean
    fun savedMethodCharges(
        core: RecordCore,
        settlement: InvoiceSettlement,
        portal: PortalInvoiceService,
        parts: SavedMethodParts,
        outcomes: AttemptOutcomes,
    ): SavedMethodCharges = SavedMethodCharges(core, settlement, portal, parts, outcomes)

    @Bean
    fun attemptOutcomes(
        core: RecordCore,
        parts: SavedMethodParts,
        events: BillingEventRecorder,
    ): AttemptOutcomes = AttemptOutcomes(core, parts.methods, parts.attempts, parts.directory, events)

    @Bean
    fun savedMethodNotices(
        core: RecordCore,
        parts: SavedMethodParts,
        payments: JdbcPaymentRepository,
        settlement: InvoiceSettlement,
        outcomes: AttemptOutcomes,
    ): SavedMethodNotices =
        SavedMethodNotices(core, NoticeParts(parts.methods, parts.attempts, payments, settlement, parts.flags, outcomes))

    // a wiring method: each parameter is one bean the sweep's parts hold
    @Suppress("LongParameterList")
    @Bean
    fun debitParts(
        parts: SavedMethodParts,
        saved: JdbcSavedMethodRepository,
        settlement: InvoiceSettlement,
        settings: BillingSettingsService,
        events: BillingEventRecorder,
        outcomes: AttemptOutcomes,
    ): DebitParts =
        DebitParts(
            saved,
            parts.methods,
            parts.attempts,
            settlement,
            settings,
            parts.directory,
            events,
            parts.providers,
            parts.flags,
            outcomes,
        )

    @Bean
    fun directDebitSweepService(
        core: RecordCore,
        parts: DebitParts,
    ): DirectDebitSweepService = DirectDebitSweepService(core, parts)

    @Bean
    fun savedMethodDtoMapper(): SavedMethodDtoMapper = SavedMethodDtoMapper()
}
