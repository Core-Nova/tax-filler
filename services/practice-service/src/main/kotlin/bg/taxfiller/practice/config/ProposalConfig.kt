package bg.taxfiller.practice.config

import bg.taxfiller.practice.client.SignatureProvider
import bg.taxfiller.practice.client.SimpleSignatureProvider
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.mapper.SignCallbackParser
import bg.taxfiller.practice.model.CallbackReader
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.repository.JdbcSignatureRepository
import bg.taxfiller.practice.repository.SignatureStore
import bg.taxfiller.practice.service.AmlGate
import bg.taxfiller.practice.service.ClientActivation
import bg.taxfiller.practice.service.ConsumerContractService
import bg.taxfiller.practice.service.ConsumerInformationService
import bg.taxfiller.practice.service.EngagementEvents
import bg.taxfiller.practice.service.EngagementFactory
import bg.taxfiller.practice.service.FeeLetterIssuing
import bg.taxfiller.practice.service.HeldWork
import bg.taxfiller.practice.service.ProposalSendService
import bg.taxfiller.practice.service.ProposalSigningService
import bg.taxfiller.practice.service.RecordCore
import bg.taxfiller.practice.service.SendFollowUps
import bg.taxfiller.practice.service.ServiceCatalogue
import bg.taxfiller.practice.service.SignatureInbox
import bg.taxfiller.practice.service.SigningEffects
import bg.taxfiller.practice.service.SigningNotices
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.validation.Validator
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock

/** Proposals out for signature: the e-signature provider, the signing records, `/send` and the provider callback. */
@Configuration
class ProposalConfig {
    /** The simple e-signature for now; a qualified provider is another [SignatureProvider] wired here. */
    @Bean
    fun signatureProvider(props: PracticeProperties): SignatureProvider = SimpleSignatureProvider(props.esign.callbackSecret)

    @Bean
    fun signatureStore(jdbc: JdbcClient): SignatureStore = JdbcSignatureRepository(jdbc)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun proposalSendService(
        core: RecordCore,
        provider: SignatureProvider,
        signatures: SignatureStore,
        events: PracticeEventRecorder,
        flags: FeatureFlags,
        letters: FeeLetterIssuing,
        notices: SigningNotices,
        consumers: ConsumerInformationService,
        gate: AmlGate,
    ): ProposalSendService =
        ProposalSendService(core, provider, signatures, events, flags, SendFollowUps(letters, notices, consumers, gate))

    @Bean
    fun engagementFactory(
        core: RecordCore,
        shape: RecordDataShape,
        catalogue: ServiceCatalogue,
        events: EngagementEvents,
        clock: Clock,
    ): EngagementFactory = EngagementFactory(core.store, shape, catalogue, events, clock)

    @Bean
    fun callbackReader(
        json: ObjectMapper,
        validator: Validator,
    ): CallbackReader = SignCallbackParser(json, validator)

    @Bean
    fun signatureInbox(
        provider: SignatureProvider,
        reader: CallbackReader,
        signatures: SignatureStore,
    ): SignatureInbox = SignatureInbox(provider, reader, signatures)

    @Bean
    fun signingEffects(
        engagements: EngagementFactory,
        activation: ClientActivation,
        events: PracticeEventRecorder,
        held: HeldWork,
    ): SigningEffects = SigningEffects(engagements, activation, events, held)

    @Bean
    fun proposalSigningService(
        core: RecordCore,
        inbox: SignatureInbox,
        flags: FeatureFlags,
        effects: SigningEffects,
        consumers: ConsumerContractService,
    ): ProposalSigningService = ProposalSigningService(core, inbox, flags, effects, consumers)
}
