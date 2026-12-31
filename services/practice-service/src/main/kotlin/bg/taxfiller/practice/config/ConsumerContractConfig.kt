package bg.taxfiller.practice.config

import bg.taxfiller.practice.model.ConsumerTerms
import bg.taxfiller.practice.repository.HeldStarts
import bg.taxfiller.practice.repository.JdbcConsumerContracts
import bg.taxfiller.practice.repository.JdbcHeldStarts
import bg.taxfiller.practice.repository.JdbcPortalSigners
import bg.taxfiller.practice.repository.LegalDetailsStore
import bg.taxfiller.practice.repository.ProposalFlow
import bg.taxfiller.practice.service.AmlGate
import bg.taxfiller.practice.service.ClearedStarts
import bg.taxfiller.practice.service.ConsumerContractParts
import bg.taxfiller.practice.service.ConsumerContractService
import bg.taxfiller.practice.service.ConsumerInformationService
import bg.taxfiller.practice.service.ConsumerNotices
import bg.taxfiller.practice.service.ConsumerPrices
import bg.taxfiller.practice.service.ConsumerStarts
import bg.taxfiller.practice.service.EngagementEvents
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.HeldWork
import bg.taxfiller.practice.service.MemberNotices
import bg.taxfiller.practice.service.RecordCore
import bg.taxfiller.practice.service.RecordStore
import bg.taxfiller.practice.service.ServiceCatalogue
import bg.taxfiller.practice.service.SigningEffects
import bg.taxfiller.practice.service.StartParts
import bg.taxfiller.practice.service.WaitingWork
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.ZoneId

/** A private person's contract made from a proposal (V44, flag `firm.proposals`): information, withdrawal, late start. */
@Configuration
class ConsumerContractConfig {
    /** The legal constants `[verify]`, from `taxfiller.practice.consumer`. */
    @Bean
    fun consumerTerms(props: PracticeProperties): ConsumerTerms {
        val consumer = props.consumer
        return ConsumerTerms(consumer.withdrawalDays, consumer.refundDays, ZoneId.of(consumer.zone), consumer.vatRateSince)
    }

    @Bean
    fun consumerContracts(
        jdbc: JdbcClient,
        json: ObjectMapper,
    ): JdbcConsumerContracts = JdbcConsumerContracts(jdbc, json)

    @Bean
    fun consumerInformationService(
        store: RecordStore,
        contracts: JdbcConsumerContracts,
        details: LegalDetailsStore,
        catalogue: ServiceCatalogue,
        terms: ConsumerTerms,
    ): ConsumerInformationService = ConsumerInformationService(store, contracts, details, ConsumerPrices(store, catalogue, terms), terms)

    @Bean
    fun consumerNotices(
        notices: MemberNotices,
        flow: ProposalFlow,
        signers: JdbcPortalSigners,
    ): ConsumerNotices = ConsumerNotices(notices, flow, signers)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun consumerContractService(
        core: RecordCore,
        contracts: JdbcConsumerContracts,
        information: ConsumerInformationService,
        engagements: EngagementEvents,
        notices: ConsumerNotices,
        flow: ProposalFlow,
        terms: ConsumerTerms,
    ): ConsumerContractService =
        ConsumerContractService(core, ConsumerContractParts(contracts, information, engagements, notices, flow, terms))

    @Bean
    fun heldStarts(jdbc: JdbcClient): HeldStarts = JdbcHeldStarts(jdbc)

    @Bean
    fun heldWork(
        gate: AmlGate,
        held: HeldStarts,
        notices: MemberNotices,
    ): HeldWork = HeldWork(gate, held, notices)

    @Bean
    fun startParts(
        core: RecordCore,
        effects: SigningEffects,
        gate: AmlGate,
    ): StartParts = StartParts(core, effects, gate)

    /** Signed work that waited for a withdrawal period (V44) or for the client's clearance (V47). */
    @Bean
    fun waitingWork(
        parts: StartParts,
        contracts: JdbcConsumerContracts,
        held: HeldStarts,
        terms: ConsumerTerms,
        transactions: FirmTransactions,
    ): WaitingWork = WaitingWork(transactions, listOf(ConsumerStarts(parts, contracts, terms), ClearedStarts(parts, held, terms)))
}
