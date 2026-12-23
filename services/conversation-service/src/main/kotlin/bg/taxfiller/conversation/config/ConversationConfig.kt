package bg.taxfiller.conversation.config

import bg.taxfiller.contracts.practice.PracticeRestClient
import bg.taxfiller.conversation.client.HttpClientNames
import bg.taxfiller.conversation.client.HttpRecordReads
import bg.taxfiller.conversation.client.SmtpMailSender
import bg.taxfiller.conversation.controller.RecordEndpoints
import bg.taxfiller.conversation.crypto.AesGcmBodyCipher
import bg.taxfiller.conversation.crypto.HmacInboundSignature
import bg.taxfiller.conversation.crypto.KeyProviders
import bg.taxfiller.conversation.event.ConversationEventRecorder
import bg.taxfiller.conversation.mapper.CommentDtoMapper
import bg.taxfiller.conversation.mapper.InboundMailParser
import bg.taxfiller.conversation.mapper.RecordDataValidator
import bg.taxfiller.conversation.mapper.RecordDtoMapper
import bg.taxfiller.conversation.model.ActiveFirmSource
import bg.taxfiller.conversation.model.AttachmentFiler
import bg.taxfiller.conversation.model.BodyCipher
import bg.taxfiller.conversation.model.ClientNames
import bg.taxfiller.conversation.model.FeatureFlags
import bg.taxfiller.conversation.model.MailSender
import bg.taxfiller.conversation.model.RecordDataShape
import bg.taxfiller.conversation.model.RecordKinds
import bg.taxfiller.conversation.model.RecordReads
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.repository.AbsenceCoverStore
import bg.taxfiller.conversation.repository.CommentStore
import bg.taxfiller.conversation.repository.FeedbackStore
import bg.taxfiller.conversation.repository.InboundMessages
import bg.taxfiller.conversation.repository.InboxSettingsStore
import bg.taxfiller.conversation.repository.JdbcAbsenceCoverStore
import bg.taxfiller.conversation.repository.JdbcInboxSettings
import bg.taxfiller.conversation.repository.JdbcMailSendClaims
import bg.taxfiller.conversation.repository.JdbcThreadReads
import bg.taxfiller.conversation.repository.MailScheduleReader
import bg.taxfiller.conversation.repository.MailSendClaims
import bg.taxfiller.conversation.repository.MailboxTokens
import bg.taxfiller.conversation.repository.MemberDirectory
import bg.taxfiller.conversation.repository.PortalContacts
import bg.taxfiller.conversation.repository.SealedStore
import bg.taxfiller.conversation.repository.SnoozeSweepReader
import bg.taxfiller.conversation.repository.ThreadReadStore
import bg.taxfiller.conversation.service.AbsenceCoverPorts
import bg.taxfiller.conversation.service.AbsenceCoverService
import bg.taxfiller.conversation.service.AutoReplyMail
import bg.taxfiller.conversation.service.ChatEvents
import bg.taxfiller.conversation.service.ChatHooks
import bg.taxfiller.conversation.service.ClientReferences
import bg.taxfiller.conversation.service.CommentEffects
import bg.taxfiller.conversation.service.CommentPorts
import bg.taxfiller.conversation.service.CommentService
import bg.taxfiller.conversation.service.CoverHooks
import bg.taxfiller.conversation.service.CoverLookup
import bg.taxfiller.conversation.service.FeedbackJobEvents
import bg.taxfiller.conversation.service.FeedbackParts
import bg.taxfiller.conversation.service.FeedbackRequestService
import bg.taxfiller.conversation.service.FeedbackRequests
import bg.taxfiller.conversation.service.FeedbackService
import bg.taxfiller.conversation.service.FirmTransactions
import bg.taxfiller.conversation.service.InboundEffects
import bg.taxfiller.conversation.service.InboundHooks
import bg.taxfiller.conversation.service.InboundMailService
import bg.taxfiller.conversation.service.InboundPorts
import bg.taxfiller.conversation.service.InboundReplies
import bg.taxfiller.conversation.service.InboundSettings
import bg.taxfiller.conversation.service.InboxHooks
import bg.taxfiller.conversation.service.InboxSla
import bg.taxfiller.conversation.service.InboxToolsParts
import bg.taxfiller.conversation.service.InboxToolsService
import bg.taxfiller.conversation.service.LiveChatHooks
import bg.taxfiller.conversation.service.MailDelivery
import bg.taxfiller.conversation.service.MailRules
import bg.taxfiller.conversation.service.MailSendHooks
import bg.taxfiller.conversation.service.MailSendParts
import bg.taxfiller.conversation.service.MailSendService
import bg.taxfiller.conversation.service.MailSendStores
import bg.taxfiller.conversation.service.MailService
import bg.taxfiller.conversation.service.MailboxRules
import bg.taxfiller.conversation.service.MailboxService
import bg.taxfiller.conversation.service.MessageAbout
import bg.taxfiller.conversation.service.MessageParts
import bg.taxfiller.conversation.service.MessageRules
import bg.taxfiller.conversation.service.MessageService
import bg.taxfiller.conversation.service.OutboundEnvelope
import bg.taxfiller.conversation.service.OutboundSteps
import bg.taxfiller.conversation.service.OwnRecordReads
import bg.taxfiller.conversation.service.PlainRules
import bg.taxfiller.conversation.service.RecordAccessService
import bg.taxfiller.conversation.service.RecordCommandService
import bg.taxfiller.conversation.service.RecordCore
import bg.taxfiller.conversation.service.RecordKindCatalogue
import bg.taxfiller.conversation.service.RecordQueryService
import bg.taxfiller.conversation.service.RecordRules
import bg.taxfiller.conversation.service.RecordRulesRegistry
import bg.taxfiller.conversation.service.RecordStore
import bg.taxfiller.conversation.service.RecordTransitionService
import bg.taxfiller.conversation.service.RecordViews
import bg.taxfiller.conversation.service.RoutedRecordReads
import bg.taxfiller.conversation.service.SealedFields
import bg.taxfiller.conversation.service.SendSettlement
import bg.taxfiller.conversation.service.SentMailLog
import bg.taxfiller.conversation.service.SnoozeSweepService
import bg.taxfiller.conversation.service.TemplateRules
import bg.taxfiller.conversation.service.ThreadAccess
import bg.taxfiller.conversation.service.ThreadCounters
import bg.taxfiller.conversation.service.ThreadRules
import bg.taxfiller.conversation.service.ThreadSearchFeed
import bg.taxfiller.conversation.service.ThreadService
import bg.taxfiller.conversation.service.ThreadStates
import bg.taxfiller.conversation.service.ThreadTagging
import bg.taxfiller.conversation.service.TriageExtras
import bg.taxfiller.conversation.service.TriageInputs
import bg.taxfiller.conversation.service.TriageService
import bg.taxfiller.conversation.service.TriageTasks
import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.security.authz.ResourceOwnerLoader
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.validation.Validator
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.mail.javamail.JavaMailSender
import org.springframework.web.client.RestClient
import java.time.Clock
import java.time.Duration

/**
 * Wiring of the record types (mailboxes, triage items, threads, messages, mail, templates), comments, the body seal, the
 * webhook and the firm's outbound e-mail.
 */
@Configuration
class ConversationConfig {
    @Bean
    fun recordKinds(): RecordKinds = RecordKinds.ALL

    @Bean
    fun recordKindCatalogue(kinds: RecordKinds): RecordKindCatalogue = RecordKindCatalogue(kinds)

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
    fun threadRules(
        sealed: SealedFields,
        feed: ThreadSearchFeed,
    ): RecordRules = ThreadRules(sealed, feed)

    /** What the firm search may know of a thread: its kind, client group and state, never a subject (AX12). */
    @Bean
    fun threadSearchFeed(
        events: ConversationEventRecorder,
        flags: FeatureFlags,
    ): ThreadSearchFeed = ThreadSearchFeed(events, flags)

    @Bean
    fun threadCounters(
        store: RecordStore,
        clock: Clock,
        feed: ThreadSearchFeed,
    ): ThreadCounters = ThreadCounters(store, clock, feed)

    @Bean
    fun messageRules(counters: ThreadCounters): RecordRules = MessageRules(counters)

    @Bean
    fun templateRules(): RecordRules = TemplateRules()

    @Bean
    fun mailRules(
        store: RecordStore,
        clients: ClientReferences,
        sealed: SealedFields,
        delivery: MailDelivery,
        settlement: SendSettlement,
    ): RecordRules = MailRules(store.reader, clients, sealed, delivery, settlement)

    /** A member's settling of a mail left in `send_check`: its claim and how long a hand-over may run. */
    @Bean
    fun sendSettlement(
        claims: MailSendClaims,
        clock: Clock,
        props: ConversationProperties,
    ): SendSettlement = SendSettlement(claims, clock, Duration.ofSeconds(props.mail.sendGraceSeconds))

    /** The firm's own e-mail goes out over SMTP (`spring.mail.*`; Mailpit locally). */
    @Bean
    fun firmMailSender(smtp: JavaMailSender): MailSender = SmtpMailSender(smtp)

    @Bean
    fun mailDelivery(
        store: RecordStore,
        sealed: SealedFields,
        sender: MailSender,
        props: ConversationProperties,
        steps: OutboundSteps,
    ): MailDelivery = MailDelivery(store, sealed, sender, props.mail.messageIdDomain, steps)

    /** What happens around the hand-over: the AF14 envelope before, the AX08 provider id kept after. */
    @Bean
    fun outboundSteps(
        envelope: OutboundEnvelope,
        sentLog: SentMailLog,
    ): OutboundSteps = OutboundSteps(envelope, sentLog)

    /** The names a template's `{{client}}` and `{{entity}}` take, from practice-service with the caller's token. */
    @Bean
    fun clientNames(props: ConversationProperties): ClientNames {
        val practice = PracticeRestClient(RestClient.builder().baseUrl(props.mail.practiceUrl.trimEnd('/')).build())
        return HttpClientNames(practice, practice)
    }

    @Bean
    fun mailService(
        core: RecordCore,
        queries: RecordQueryService,
        commands: RecordCommandService,
        names: ClientNames,
    ): MailService = MailService(core, queries, commands, names)

    @Bean
    fun mailSendParts(
        delivery: MailDelivery,
        counters: ThreadCounters,
        stores: MailSendStores,
        json: ObjectMapper,
        hooks: MailSendHooks,
    ): MailSendParts = MailSendParts(delivery, counters, stores, json, hooks)

    @Bean
    fun mailSendHooks(
        inbox: InboxHooks,
        events: ConversationEventRecorder,
    ): MailSendHooks = MailSendHooks(inbox, events)

    @Bean
    fun mailSendStores(
        schedule: MailScheduleReader,
        claims: MailSendClaims,
    ): MailSendStores = MailSendStores(schedule, claims)

    /** The committed claim before each hand-over of a firm e-mail (AX08), over `mail_send_claim`. */
    @Bean
    fun mailSendClaims(jdbc: JdbcClient): MailSendClaims = JdbcMailSendClaims(jdbc)

    @Bean
    fun mailSendService(
        core: RecordCore,
        parts: MailSendParts,
    ): MailSendService = MailSendService(core, parts)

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
    fun recordViews(
        sealed: SealedFields,
        sla: InboxSla,
        states: ThreadStates,
        about: MessageAbout,
    ): RecordViews = RecordViews(sealed, sla, states, about)

    /** Thread states (AF13, flag `firm.thread_states`): the members' read markers and who owes the next answer. */
    @Bean
    fun threadReads(jdbc: JdbcClient): ThreadReadStore = JdbcThreadReads(jdbc)

    @Bean
    fun threadStates(
        flags: FeatureFlags,
        settings: InboxSettingsStore,
        reads: ThreadReadStore,
        clock: Clock,
    ): ThreadStates = ThreadStates(flags, settings, reads, clock)

    /** The firm inbox tools (AF37, flag `firm.inbox_tools`): the settings, the first-reply clock and the thread hooks. */
    @Bean
    fun inboxSettings(jdbc: JdbcClient): InboxSettingsStore = JdbcInboxSettings(jdbc)

    @Bean
    fun inboxSla(
        flags: FeatureFlags,
        settings: InboxSettingsStore,
        clock: Clock,
    ): InboxSla = InboxSla(flags, settings, clock)

    @Bean
    fun inboxToolsService(
        core: RecordCore,
        sla: InboxSla,
        settings: InboxSettingsStore,
        members: MemberDirectory,
        events: ConversationEventRecorder,
    ): InboxToolsService = InboxToolsService(core, InboxToolsParts(sla, settings, members, events))

    @Bean
    fun recordCore(
        store: RecordStore,
        transactions: FirmTransactions,
        rules: RecordRulesRegistry,
        views: RecordViews,
        clock: Clock,
    ): RecordCore = RecordCore(store, transactions, rules, views, views.sealed, clock)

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
        inputs: TriageInputs,
        guard: PermissionGuard,
        extras: TriageExtras,
        tagging: ThreadTagging,
    ): TriageService =
        TriageService(
            core,
            RecordQueryService(core.store, core.transactions, core.views),
            inputs,
            tagging,
            guard,
            extras.events,
            extras,
        )

    @Bean
    fun triageInputs(
        clients: ClientReferences,
        core: RecordCore,
    ): TriageInputs = TriageInputs(clients, core.clock)

    /** Files a thread to a client group, and its e-mail attachments with it (AF14a). */
    @Bean
    fun threadTagging(
        core: RecordCore,
        feed: ThreadSearchFeed,
        filer: AttachmentFiler,
    ): ThreadTagging = ThreadTagging(core.store, core.clock, feed, filer)

    @Bean
    fun triageExtras(
        tasks: TriageTasks,
        inbox: InboxToolsService,
        events: ConversationEventRecorder,
    ): TriageExtras = TriageExtras(tasks, inbox, events)

    @Bean
    fun snoozeSweepService(
        core: RecordCore,
        due: SnoozeSweepReader,
        events: ConversationEventRecorder,
        absences: AbsenceProjection,
    ): SnoozeSweepService = SnoozeSweepService(core, due, events, absences)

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
        hooks: InboundHooks,
    ): InboundEffects = InboundEffects(flags, events, sealed, json, hooks)

    @Bean
    fun inboundHooks(
        cover: CoverHooks,
        replies: InboundReplies,
        threads: ThreadSearchFeed,
    ): InboundHooks = InboundHooks(cover, replies, threads)

    @Bean
    fun inboundMailService(
        core: RecordCore,
        ports: InboundPorts,
        effects: InboundEffects,
        props: ConversationProperties,
    ): InboundMailService =
        InboundMailService(core, ports, effects, InboundSettings(props.inbound.maxBytes, Duration.ofSeconds(props.inbound.maxSkewSeconds)))

    /** The one `ResourceOwnerLoader`: the `/{id}` record of every type and comments, in the caller's active firm. */
    @Bean
    fun recordAccess(
        kinds: RecordKinds,
        store: RecordStore,
        transactions: FirmTransactions,
        activeFirm: ActiveFirmSource,
        comments: CommentStore,
    ): ResourceOwnerLoader = RecordAccessService(kinds, store.reader, store.rows, transactions, activeFirm, comments)

    @Bean
    fun recordDtoMapper(json: ObjectMapper): RecordDtoMapper = RecordDtoMapper(json)

    @Bean
    fun commentDtoMapper(
        json: ObjectMapper,
        validator: Validator,
    ): CommentDtoMapper = CommentDtoMapper(json, validator)

    @Bean
    fun threadService(
        queries: RecordQueryService,
        sealed: SealedFields,
        states: ThreadStates,
        transactions: FirmTransactions,
    ): ThreadService = ThreadService(queries, sealed, states, transactions)

    @Bean
    fun threadAccess(
        guard: PermissionGuard,
        store: RecordStore,
    ): ThreadAccess = ThreadAccess(guard, store)

    @Bean
    fun messageParts(
        shape: RecordDataShape,
        access: ThreadAccess,
        counters: ThreadCounters,
        chat: ChatEvents,
        json: ObjectMapper,
    ): MessageParts = MessageParts(shape, access, counters, chat, json)

    /** "Ask about this" (AF58, flag `portal.return_documents`). */
    @Bean
    fun messageAbout(flags: FeatureFlags): MessageAbout = MessageAbout(flags)

    /** Absence and cover (AF05, flag `firm.absence_cover`): a client's messages go to the cover while the lead is away. */
    @Bean
    fun absenceCoverStore(jdbc: JdbcClient): AbsenceCoverStore = JdbcAbsenceCoverStore(jdbc)

    @Bean
    fun coverLookup(
        store: AbsenceCoverStore,
        absences: AbsenceProjection,
        flags: FeatureFlags,
    ): CoverLookup = CoverLookup(store, absences, flags)

    @Bean
    fun autoReplyMail(
        sender: MailSender,
        props: ConversationProperties,
    ): AutoReplyMail = AutoReplyMail(sender, props.mail.messageIdDomain)

    @Bean
    fun absenceCoverPorts(
        lookup: CoverLookup,
        events: ConversationEventRecorder,
        mail: AutoReplyMail,
        access: ThreadAccess,
        json: ObjectMapper,
    ): AbsenceCoverPorts = AbsenceCoverPorts(lookup, events, mail, access, json)

    @Bean
    fun absenceCoverService(
        core: RecordCore,
        ports: AbsenceCoverPorts,
    ): AbsenceCoverService = AbsenceCoverService(core, ports)

    @Bean
    fun chatEvents(
        events: ConversationEventRecorder,
        contacts: PortalContacts,
        feedback: FeedbackRequests,
        hooks: ChatHooks,
    ): ChatEvents = ChatEvents(events, contacts, feedback, hooks)

    @Bean
    fun chatHooks(
        cover: CoverHooks,
        inbox: InboxHooks,
        live: LiveChatHooks,
        about: MessageAbout,
    ): ChatHooks = ChatHooks(cover, inbox, live, about)

    /** Client feedback (AF43): the requests for a rating, the work event that makes them and the portal's prompt and answer. */
    @Bean
    fun feedbackRequests(
        store: FeedbackStore,
        contacts: PortalContacts,
        flags: FeatureFlags,
        clock: Clock,
    ): FeedbackRequests = FeedbackRequestService(store, contacts, flags, clock)

    @Bean
    fun feedbackJobEvents(
        requests: FeedbackRequests,
        transactions: FirmTransactions,
    ): FeedbackJobEvents = FeedbackJobEvents(requests, transactions)

    @Bean
    fun feedbackParts(
        flags: FeatureFlags,
        guard: PermissionGuard,
        sealed: SealedFields,
        events: ConversationEventRecorder,
        clock: Clock,
    ): FeedbackParts = FeedbackParts(flags, guard, sealed, events, clock)

    @Bean
    fun feedbackService(
        store: FeedbackStore,
        parts: FeedbackParts,
        transactions: FirmTransactions,
    ): FeedbackService = FeedbackService(store, parts, transactions)

    /** `to-task`: the task's title sealed on the item and the command `work.create_task`. */
    @Bean
    fun triageTasks(
        sealed: SealedFields,
        events: ConversationEventRecorder,
    ): TriageTasks = TriageTasks(sealed, events)

    @Bean
    fun messageService(
        core: RecordCore,
        queries: RecordQueryService,
        commands: RecordCommandService,
        parts: MessageParts,
    ): MessageService = MessageService(core, queries, commands, parts)

    /**
     * Whether a caller may read a commented record: this service's own records here, any other service's by asking it
     * over HTTP with the caller's token (`taxfiller.conversation.comments.records`).
     */
    @Bean
    fun recordReads(
        kinds: RecordKinds,
        store: RecordStore,
        transactions: FirmTransactions,
        guard: PermissionGuard,
        props: ConversationProperties,
    ): RecordReads =
        RoutedRecordReads(
            OwnRecordReads(kinds, store, transactions, guard),
            HttpRecordReads(HttpRecordReads.parse(props.comments.records)),
        )

    @Bean
    fun commentService(
        comments: CommentStore,
        members: MemberDirectory,
        reads: RecordReads,
        core: RecordCore,
        effects: CommentEffects,
    ): CommentService =
        CommentService(CommentPorts(comments, members, reads, core.store.idempotency, core.store.activity), effects, core.transactions)

    @Bean
    fun commentEffects(
        sealed: SealedFields,
        events: ConversationEventRecorder,
        guard: PermissionGuard,
        json: ObjectMapper,
        clock: Clock,
    ): CommentEffects = CommentEffects(sealed, events, guard, json, clock)

    @Bean
    fun recordEndpoints(
        queries: RecordQueryService,
        commands: RecordCommandService,
        transitions: RecordTransitionService,
        mapper: RecordDtoMapper,
    ): RecordEndpoints = RecordEndpoints(queries, commands, transitions, mapper)
}
