package bg.taxfiller.conversation.config

import bg.taxfiller.conversation.controller.RecordEndpoints
import bg.taxfiller.conversation.crypto.AesGcmBodyCipher
import bg.taxfiller.conversation.crypto.HmacInboundSignature
import bg.taxfiller.conversation.crypto.KeyProviders
import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.mapper.InboundMailParser
import bg.taxfiller.conversation.mapper.RecordDataValidator
import bg.taxfiller.conversation.mapper.RecordDtoMapper
import bg.taxfiller.conversation.model.ActiveFirmSource
import bg.taxfiller.conversation.model.BodyCipher
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.MessageKind
import bg.taxfiller.conversation.model.RecordDataShape
import bg.taxfiller.conversation.model.RecordKinds
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.repository.InboundMessages
import bg.taxfiller.conversation.repository.MailboxTokens
import bg.taxfiller.conversation.repository.SealedStore
import bg.taxfiller.conversation.repository.SnoozeSweepReader
import bg.taxfiller.conversation.service.ClientReferences
import bg.taxfiller.conversation.service.FirmTransactions
import bg.taxfiller.conversation.service.InboundEffects
import bg.taxfiller.conversation.service.InboundMailService
import bg.taxfiller.conversation.service.InboundPorts
import bg.taxfiller.conversation.service.InboundSettings
import bg.taxfiller.conversation.service.MailboxRules
import bg.taxfiller.conversation.service.MailboxService
import bg.taxfiller.conversation.service.PlainRules
import bg.taxfiller.conversation.service.RecordAccessService
import bg.taxfiller.conversation.service.RecordCommandService
import bg.taxfiller.conversation.service.RecordCore
import bg.taxfiller.conversation.service.RecordQueryService
import bg.taxfiller.conversation.service.RecordRules
import bg.taxfiller.conversation.service.RecordRulesRegistry
import bg.taxfiller.conversation.service.RecordStore
import bg.taxfiller.conversation.service.RecordTransitionService
import bg.taxfiller.conversation.service.RecordViews
import bg.taxfiller.conversation.service.SealedFields
import bg.taxfiller.conversation.service.SnoozeSweepService
import bg.taxfiller.conversation.service.ThreadTagging
import bg.taxfiller.conversation.service.TriageInputs
import bg.taxfiller.conversation.service.TriageService
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.validation.Validator
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock
import java.time.Duration

/** Wiring of the record types (mailboxes, triage items; threads and messages stored for slice B), the body seal and the webhook. */
@Configuration
class ConversationConfig {
    @Bean
    fun recordKinds(): RecordKinds = RecordKinds.ALL

    @Bean
    fun clientReferences(guard: PermissionGuard): ClientReferences = ClientReferences(guard)

    /** AES-256-GCM under the body keys; the development key only behind a plain-http issuer (local runs and tests). */
    @Bean
    fun bodyCipher(
        props: ConversationProperties,
        @Value("\${taxfiller.security.issuer}") issuer: String,
    ): BodyCipher = AesGcmBodyCipher(KeyProviders.create(props.crypto.bodyKeys, props.crypto.activeKey, issuer))

    @Bean
    fun sealedFields(
        store: SealedStore,
        cipher: BodyCipher,
        json: ObjectMapper,
    ): SealedFields = SealedFields(store, cipher, json)

    @Bean
    fun mailboxRules(store: RecordStore): RecordRules = MailboxRules(store.reader)

    @Bean
    fun triageRules(): RecordRules = PlainRules(TriageItemKind.type)

    @Bean
    fun threadRules(): RecordRules = PlainRules(ThreadKind.type)

    @Bean
    fun messageRules(): RecordRules = PlainRules(MessageKind.type)

    /** One rules object per record type (the beans above); a new type registers its own as a bean. */
    @Bean
    fun recordRules(rules: List<RecordRules>): RecordRulesRegistry = RecordRulesRegistry(rules)

    /** Checks `data` against the type's `*Data` DTO. */
    @Bean
    fun recordDataShape(
        json: ObjectMapper,
        validator: Validator,
    ): RecordDataShape = RecordDataValidator(json, validator)

    @Bean
    fun recordViews(sealed: SealedFields): RecordViews = RecordViews(sealed)

    @Bean
    fun recordCore(
        store: RecordStore,
        transactions: FirmTransactions,
        rules: RecordRulesRegistry,
        views: RecordViews,
        clock: Clock,
    ): RecordCore = RecordCore(store, transactions, rules, views, clock)

    @Bean
    fun recordCommandService(
        core: RecordCore,
        shape: RecordDataShape,
        json: ObjectMapper,
    ): RecordCommandService = RecordCommandService(core, shape, json)

    @Bean
    fun recordTransitionService(
        core: RecordCore,
        guard: PermissionGuard,
    ): RecordTransitionService = RecordTransitionService(core, guard)

    @Bean
    fun recordQueryService(
        store: RecordStore,
        transactions: FirmTransactions,
        views: RecordViews,
    ): RecordQueryService = RecordQueryService(store, transactions, views)

    @Bean
    fun mailboxService(
        core: RecordCore,
        commands: RecordCommandService,
        tokens: MailboxTokens,
        props: ConversationProperties,
        json: ObjectMapper,
    ): MailboxService = MailboxService(core, commands, tokens, props.inbound.domain, json)

    @Bean
    fun triageService(
        core: RecordCore,
        queries: RecordQueryService,
        clients: ClientReferences,
        guard: PermissionGuard,
        sealed: SealedFields,
    ): TriageService = TriageService(core, queries, TriageInputs(clients, core.clock), ThreadTagging(core.store, core.clock), guard, sealed)

    @Bean
    fun snoozeSweepService(
        core: RecordCore,
        due: SnoozeSweepReader,
    ): SnoozeSweepService = SnoozeSweepService(core, due)

    /** The provider webhook's inputs: the mailbox tokens, the messages taken in, the parser and the signature (secret from config). */
    @Bean
    fun inboundPorts(
        tokens: MailboxTokens,
        messages: InboundMessages,
        props: ConversationProperties,
        json: ObjectMapper,
        validator: Validator,
    ): InboundPorts = InboundPorts(tokens, messages, InboundMailParser(json, validator), HmacInboundSignature(props.inbound.signingSecret))

    @Bean
    fun inboundEffects(
        flags: FeatureFlags,
        events: ConversationEventRecorder,
        sealed: SealedFields,
        json: ObjectMapper,
    ): InboundEffects = InboundEffects(flags, events, sealed, json)

    @Bean
    fun inboundMailService(
        core: RecordCore,
        ports: InboundPorts,
        effects: InboundEffects,
        props: ConversationProperties,
    ): InboundMailService =
        InboundMailService(core, ports, effects, InboundSettings(props.inbound.maxBytes, Duration.ofSeconds(props.inbound.maxSkewSeconds)))

    /** The one `ResourceOwnerLoader`: the `/{id}` record of every type, in the caller's active firm. */
    @Bean
    fun recordAccess(
        kinds: RecordKinds,
        store: RecordStore,
        transactions: FirmTransactions,
        activeFirm: ActiveFirmSource,
    ): ResourceOwnerLoader = RecordAccessService(kinds, store.reader, store.rows, transactions, activeFirm)

    @Bean
    fun recordDtoMapper(json: ObjectMapper): RecordDtoMapper = RecordDtoMapper(json)

    @Bean
    fun recordEndpoints(
        queries: RecordQueryService,
        commands: RecordCommandService,
        transitions: RecordTransitionService,
        mapper: RecordDtoMapper,
    ): RecordEndpoints = RecordEndpoints(queries, commands, transitions, mapper)
}
