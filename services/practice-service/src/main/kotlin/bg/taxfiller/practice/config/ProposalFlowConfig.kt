package bg.taxfiller.practice.config

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.event.ProposalSweepScheduler
import bg.taxfiller.practice.mapper.PortalProposalMapper
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.repository.JdbcProposalFlow
import bg.taxfiller.practice.repository.ProposalFlow
import bg.taxfiller.practice.service.AcceptanceParts
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.ProposalAcceptanceService
import bg.taxfiller.practice.service.ProposalFeeChangeService
import bg.taxfiller.practice.service.ProposalSigningService
import bg.taxfiller.practice.service.ProposalSweepParts
import bg.taxfiller.practice.service.ProposalSweepService
import bg.taxfiller.practice.service.ProposalSweepSettings
import bg.taxfiller.practice.service.RecordCore
import bg.taxfiller.records.AccessProjection
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import java.math.BigDecimal
import java.time.Clock

/** Online acceptance, reminders, expiry and the yearly renewal of proposals (AF32, flag `firm.proposals`). */
@Configuration
class ProposalFlowConfig {
    @Bean
    fun proposalFlow(jdbc: JdbcClient): ProposalFlow = JdbcProposalFlow(jdbc)

    @Bean
    fun portalProposalMapper(json: ObjectMapper): PortalProposalMapper = PortalProposalMapper(json)

    @Bean
    fun proposalAcceptanceService(
        core: RecordCore,
        signing: ProposalSigningService,
        flow: ProposalFlow,
        flags: FeatureFlags,
    ): ProposalAcceptanceService = ProposalAcceptanceService(core, AcceptanceParts(signing, flow, flags))

    @Bean
    fun proposalFeeChangeService(
        core: RecordCore,
        flags: FeatureFlags,
    ): ProposalFeeChangeService = ProposalFeeChangeService(core, flags)

    @Bean
    fun proposalSweepSettings(
        @Value("\${taxfiller.practice.proposals.reminder-max:6}") reminderMax: Int,
        @Value("\${taxfiller.practice.proposals.renewal-lead-days:60}") leadDays: Int,
        @Value("\${taxfiller.practice.proposals.renewal-percent:0}") percent: BigDecimal,
    ): ProposalSweepSettings = ProposalSweepSettings(reminderMax, leadDays, percent)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun proposalSweepParts(
        core: RecordCore,
        shape: RecordDataShape,
        flow: ProposalFlow,
        projection: AccessProjection,
        events: PracticeEventRecorder,
        currencies: CurrencyCalendar,
    ): ProposalSweepParts = ProposalSweepParts(core.store, shape, flow, projection, events, currencies)

    @Bean
    fun proposalSweepService(
        parts: ProposalSweepParts,
        settings: ProposalSweepSettings,
        flags: FeatureFlags,
        transactions: FirmTransactions,
        clock: Clock,
    ): ProposalSweepService = ProposalSweepService(parts, transactions, flags, settings, clock)
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.practice.proposals", name = ["sweep-enabled"], havingValue = "true", matchIfMissing = true)
class ProposalSweepSchedulingConfig {
    @Bean
    fun proposalSweepScheduler(sweep: ProposalSweepService): ProposalSweepScheduler = ProposalSweepScheduler(sweep)
}
