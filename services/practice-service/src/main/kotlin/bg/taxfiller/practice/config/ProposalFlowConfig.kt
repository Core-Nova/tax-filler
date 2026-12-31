package bg.taxfiller.practice.config

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.event.ProposalSweepScheduler
import bg.taxfiller.practice.mapper.FeeLetterMapper
import bg.taxfiller.practice.mapper.PortalProposalMapper
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.repository.FeeLetterRepository
import bg.taxfiller.practice.repository.JdbcFeeLetterRepository
import bg.taxfiller.practice.repository.JdbcProposalFlow
import bg.taxfiller.practice.repository.ProposalFlow
import bg.taxfiller.practice.service.AcceptanceParts
import bg.taxfiller.practice.service.ConsumerContractService
import bg.taxfiller.practice.service.ConsumerInformationService
import bg.taxfiller.practice.service.ConsumerStartService
import bg.taxfiller.practice.service.FeeLetterDrafting
import bg.taxfiller.practice.service.FeeLetterReadService
import bg.taxfiller.practice.service.FeeLetterService
import bg.taxfiller.practice.service.FeeLetterSettings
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
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun proposalAcceptanceService(
        core: RecordCore,
        signing: ProposalSigningService,
        flow: ProposalFlow,
        flags: FeatureFlags,
        information: ConsumerInformationService,
        consumers: ConsumerContractService,
    ): ProposalAcceptanceService = ProposalAcceptanceService(core, AcceptanceParts(signing, flow, flags, information, consumers))

    @Bean
    fun proposalFeeChangeService(
        core: RecordCore,
        flags: FeatureFlags,
        letters: FeeLetterDrafting,
    ): ProposalFeeChangeService = ProposalFeeChangeService(core, flags, letters)

    @Bean
    fun feeLetterRepository(
        jdbc: JdbcClient,
        json: ObjectMapper,
    ): FeeLetterRepository = JdbcFeeLetterRepository(jdbc, json)

    /** `[verify]` the notice before a changed fee applies: contract law and the engagement letter decide; configure per deployment. */
    @Bean
    fun feeLetterSettings(
        @Value("\${taxfiller.practice.proposals.fee-change-notice-days:14}") noticeDays: Int,
    ): FeeLetterSettings = FeeLetterSettings(noticeDays)

    @Bean
    fun feeLetterService(
        letters: FeeLetterRepository,
        flow: ProposalFlow,
        events: PracticeEventRecorder,
        currencies: CurrencyCalendar,
        settings: FeeLetterSettings,
    ): FeeLetterService = FeeLetterService(letters, flow, events, currencies, settings)

    @Bean
    fun feeLetterReadService(
        core: RecordCore,
        letters: FeeLetterRepository,
        flags: FeatureFlags,
        acceptance: ProposalAcceptanceService,
    ): FeeLetterReadService = FeeLetterReadService(core, letters, flags, acceptance)

    @Bean
    fun feeLetterMapper(): FeeLetterMapper = FeeLetterMapper()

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
    fun proposalSweepScheduler(
        sweep: ProposalSweepService,
        starts: ConsumerStartService,
    ): ProposalSweepScheduler = ProposalSweepScheduler(sweep, starts)
}
