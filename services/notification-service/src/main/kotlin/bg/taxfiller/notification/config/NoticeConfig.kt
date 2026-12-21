package bg.taxfiller.notification.config

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.client.DevSinkTextSender
import bg.taxfiller.notification.client.EmailSender
import bg.taxfiller.notification.client.ExpoPushReceipts
import bg.taxfiller.notification.client.ExpoPushSender
import bg.taxfiller.notification.client.HttpExpoTransport
import bg.taxfiller.notification.client.HttpSmsSender
import bg.taxfiller.notification.client.HttpTextProvider
import bg.taxfiller.notification.client.HttpViberSender
import bg.taxfiller.notification.client.JdkTextTransport
import bg.taxfiller.notification.client.LogOnlyPushReceipts
import bg.taxfiller.notification.client.LogOnlyPushSender
import bg.taxfiller.notification.client.LogOnlySmsSender
import bg.taxfiller.notification.client.LogOnlyViberSender
import bg.taxfiller.notification.client.PushReceipts
import bg.taxfiller.notification.client.PushSender
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.SmsSender
import bg.taxfiller.notification.client.ViberSender
import bg.taxfiller.notification.client.expoReceiptsUrl
import bg.taxfiller.notification.crypto.AesGcmTokenCipher
import bg.taxfiller.notification.crypto.TokenKeys
import bg.taxfiller.notification.crypto.UnavailableTokenCipher
import bg.taxfiller.notification.event.DeliveryScheduler
import bg.taxfiller.notification.event.DigestScheduler
import bg.taxfiller.notification.event.NotifyRequestedConsumer
import bg.taxfiller.notification.event.NotifyRequestedListener
import bg.taxfiller.notification.event.PushReceiptScheduler
import bg.taxfiller.notification.mapper.CatalogueYamlMapper
import bg.taxfiller.notification.mapper.ControlsDtoMapper
import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.mapper.NotificationDtoMapper
import bg.taxfiller.notification.metrics.MicrometerNoticeMetrics
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.NoticeMetrics
import bg.taxfiller.notification.model.SuppressionGate
import bg.taxfiller.notification.model.TextTemplates
import bg.taxfiller.notification.model.TokenCipher
import bg.taxfiller.notification.repository.CatalogueRepository
import bg.taxfiller.notification.repository.ClasspathCatalogueRepository
import bg.taxfiller.notification.repository.DeliveryRepository
import bg.taxfiller.notification.repository.DeviceTokenRepository
import bg.taxfiller.notification.repository.DigestRepository
import bg.taxfiller.notification.repository.FirmSettingsRepository
import bg.taxfiller.notification.repository.JdbcDeliveryRepository
import bg.taxfiller.notification.repository.JdbcDeviceTokenRepository
import bg.taxfiller.notification.repository.JdbcDigestRepository
import bg.taxfiller.notification.repository.JdbcFirmSettingsRepository
import bg.taxfiller.notification.repository.JdbcMuteRepository
import bg.taxfiller.notification.repository.JdbcPreferenceRepository
import bg.taxfiller.notification.repository.JdbcPushTicketRepository
import bg.taxfiller.notification.repository.MuteRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.repository.PushTicketRepository
import bg.taxfiller.notification.repository.TemplateRepository
import bg.taxfiller.notification.service.AudienceGuard
import bg.taxfiller.notification.service.ControlsService
import bg.taxfiller.notification.service.DeliveryPolicy
import bg.taxfiller.notification.service.DeliveryService
import bg.taxfiller.notification.service.DeviceTokenService
import bg.taxfiller.notification.service.DigestComposer
import bg.taxfiller.notification.service.DigestPorts
import bg.taxfiller.notification.service.DigestService
import bg.taxfiller.notification.service.EmailSendPolicy
import bg.taxfiller.notification.service.FirmDefaultsService
import bg.taxfiller.notification.service.FirmScopeReader
import bg.taxfiller.notification.service.InboxService
import bg.taxfiller.notification.service.LinkBuilder
import bg.taxfiller.notification.service.NoticeCatalogueService
import bg.taxfiller.notification.service.NoticeContext
import bg.taxfiller.notification.service.NoticeRenderer
import bg.taxfiller.notification.service.NoticeRequestService
import bg.taxfiller.notification.service.ParamValidator
import bg.taxfiller.notification.service.PreferenceExtras
import bg.taxfiller.notification.service.PreferenceReader
import bg.taxfiller.notification.service.PreferenceService
import bg.taxfiller.notification.service.PushReceiptService
import bg.taxfiller.notification.service.RetryPolicy
import bg.taxfiller.notification.service.SentService
import bg.taxfiller.notification.service.TemplateRenderer
import bg.taxfiller.notification.service.channel.ChannelAdapter
import bg.taxfiller.notification.service.channel.EmailChannel
import bg.taxfiller.notification.service.channel.InAppChannel
import bg.taxfiller.notification.service.channel.PushChannel
import bg.taxfiller.notification.service.channel.SmsChannel
import bg.taxfiller.notification.service.channel.TextDelivery
import bg.taxfiller.notification.service.channel.ViberChannel
import com.fasterxml.jackson.databind.ObjectMapper
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.io.ResourceLoader
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import java.time.Clock
import java.time.Duration

/** Wiring of the catalogue path (AX11): repositories, providers, channel adapters and services. */
@Configuration
class NoticeConfig {
    @Bean
    fun catalogueRepository(resources: ResourceLoader): CatalogueRepository = ClasspathCatalogueRepository(resources, CatalogueYamlMapper())

    @Bean
    fun preferenceRepository(jdbc: JdbcClient): PreferenceRepository = JdbcPreferenceRepository(jdbc)

    @Bean
    fun muteRepository(jdbc: JdbcClient): MuteRepository = JdbcMuteRepository(jdbc)

    @Bean
    fun firmSettingsRepository(jdbc: JdbcClient): FirmSettingsRepository = JdbcFirmSettingsRepository(jdbc)

    @Bean
    fun digestRepository(jdbc: JdbcClient): DigestRepository = JdbcDigestRepository(jdbc)

    @Bean
    fun deviceTokenRepository(jdbc: JdbcClient): DeviceTokenRepository = JdbcDeviceTokenRepository(jdbc)

    @Bean
    fun pushTicketRepository(jdbc: JdbcClient): PushTicketRepository = JdbcPushTicketRepository(jdbc)

    @Bean
    fun deliveryRepository(jdbc: JdbcClient): DeliveryRepository = JdbcDeliveryRepository(jdbc)

    @Bean
    fun noticeMapper(json: ObjectMapper): NoticeMapper = NoticeMapper(json)

    @Bean
    fun notificationDtoMapper(): NotificationDtoMapper = NotificationDtoMapper()

    @Bean
    fun controlsDtoMapper(grid: NotificationDtoMapper): ControlsDtoMapper = ControlsDtoMapper(grid)

    @Bean
    fun noticeMetrics(registry: MeterRegistry): NoticeMetrics = MicrometerNoticeMetrics(registry)

    /** Sealed device tokens; behind an https issuer without keys every registration answers 503 `push_unavailable`. */
    @Bean
    fun tokenCipher(
        props: NotificationProperties,
        @Value("\${taxfiller.security.issuer:}") issuer: String,
    ): TokenCipher =
        TokenKeys.choose(props.notices.tokenKeys, props.notices.tokenKeyActive, issuer)?.let { AesGcmTokenCipher(it) }
            ?: UnavailableTokenCipher()

    @Bean
    fun pushSender(
        props: NotificationProperties,
        json: ObjectMapper,
    ): PushSender =
        when (props.notices.push) {
            "expo" -> ExpoPushSender(HttpExpoTransport(props.notices.expoUrl, props.notices.expoAccessToken), json)
            else -> LogOnlyPushSender()
        }

    @Bean
    fun pushReceipts(
        props: NotificationProperties,
        json: ObjectMapper,
    ): PushReceipts =
        when (props.notices.push) {
            "expo" ->
                ExpoPushReceipts(
                    HttpExpoTransport(expoReceiptsUrl(props.notices.expoUrl), props.notices.expoAccessToken),
                    json,
                )
            else -> LogOnlyPushReceipts()
        }

    @Bean
    fun pushReceiptService(
        tickets: PushTicketRepository,
        devices: DeviceTokenRepository,
        receipts: PushReceipts,
        flags: FeatureFlags,
        clock: Clock,
    ): PushReceiptService = PushReceiptService(tickets, devices, receipts, flags, clock)

    /** `log` (default, accepts and forgets), `dev` (in-memory sink) or `http` (the provider at `NOTIFICATION_SMS_URL`). */
    @Bean
    fun smsSender(
        props: NotificationProperties,
        json: ObjectMapper,
    ): SmsSender =
        when (props.notices.sms) {
            "http" ->
                HttpSmsSender(
                    HttpTextProvider("sms", JdkTextTransport(requireUrl("sms", props.notices.smsUrl), props.notices.smsToken), json),
                )
            "dev" -> DevSinkTextSender("sms")
            else -> LogOnlySmsSender()
        }

    /** As [smsSender], for Viber (`NOTIFICATION_VIBER_URL`). */
    @Bean
    fun viberSender(
        props: NotificationProperties,
        json: ObjectMapper,
    ): ViberSender =
        when (props.notices.viber) {
            "http" ->
                HttpViberSender(
                    HttpTextProvider(
                        "viber",
                        JdkTextTransport(requireUrl("viber", props.notices.viberUrl), props.notices.viberToken),
                        json,
                    ),
                )
            "dev" -> DevSinkTextSender("viber")
            else -> LogOnlyViberSender()
        }

    private fun requireUrl(
        channel: String,
        url: String,
    ): String =
        url.ifBlank {
            throw IllegalStateException("NOTIFICATION_${channel.uppercase()}_URL is required when the $channel provider is http")
        }

    @Bean
    fun linkBuilder(props: NotificationProperties): LinkBuilder = LinkBuilder(props.notices.webBase, props.notices.appScheme)

    @Bean
    fun channelAdapters(
        providers: ChannelProviders,
        renderer: TemplateRenderer,
        links: LinkBuilder,
        pushing: PushingSupport,
        texts: TextDelivery,
    ): List<ChannelAdapter> =
        listOf(
            InAppChannel(),
            EmailChannel(providers.directory, providers.email, renderer, links, providers.suppression),
            PushChannel(pushing.devices, pushing.cipher, providers.push, links, pushing.tickets, pushing.flags, pushing.clock),
            SmsChannel(texts),
            ViberChannel(texts),
        )

    @Bean
    fun pushingSupport(
        devices: DeviceTokenRepository,
        cipher: TokenCipher,
        tickets: PushTicketRepository,
        flags: FeatureFlags,
        clock: Clock,
    ): PushingSupport = PushingSupport(devices, cipher, tickets, flags, clock)

    @Bean
    fun textSenders(
        sms: SmsSender,
        viber: ViberSender,
    ): TextSenders = TextSenders(sms, viber)

    @Bean
    fun channelProviders(
        directory: RecipientDirectory,
        email: EmailSender,
        push: PushSender,
        text: TextSenders,
        suppression: SuppressionGate,
    ): ChannelProviders = ChannelProviders(directory, email, push, text.sms, text.viber, suppression)

    @Bean
    fun preferenceReader(
        preferences: PreferenceRepository,
        mapper: NoticeMapper,
        digests: DigestRepository,
    ): PreferenceReader = PreferenceReader(preferences, mapper, digests)

    @Bean
    fun firmScopeReader(
        mutes: MuteRepository,
        settings: FirmSettingsRepository,
        mapper: NoticeMapper,
    ): FirmScopeReader = FirmScopeReader(mutes, settings, mapper)

    @Bean
    fun deliveryPolicy(): DeliveryPolicy = DeliveryPolicy()

    @Bean
    fun noticeContext(
        catalogue: CatalogueRepository,
        deliveries: DeliveryRepository,
        readers: NoticeReaders,
        support: NoticeSupport,
    ): NoticeContext =
        NoticeContext(catalogue, readers.preferences, deliveries, support.metrics, support.clock, readers.scopes, readers.policy)

    @Bean
    fun noticeReaders(
        preferences: PreferenceReader,
        scopes: FirmScopeReader,
        policy: DeliveryPolicy,
    ): NoticeReaders = NoticeReaders(preferences, scopes, policy)

    @Bean
    fun noticeSupport(
        metrics: NoticeMetrics,
        clock: Clock,
    ): NoticeSupport = NoticeSupport(metrics, clock)

    @Bean
    fun noticeRenderer(): NoticeRenderer = NoticeRenderer()

    @Bean
    fun noticeRequestService(
        context: NoticeContext,
        flags: FeatureFlags,
        mapper: NoticeMapper,
        audience: AudienceGuard,
    ): NoticeRequestService = NoticeRequestService(context, flags, mapper, audience)

    /** V27: the audience check of `notify.requested` (strict mode behind `notifications.audience_strict`). */
    @Bean
    fun audienceGuard(
        flags: FeatureFlags,
        metrics: NoticeMetrics,
    ): AudienceGuard = AudienceGuard(flags, metrics)

    @Bean
    fun deliveryService(
        context: NoticeContext,
        @Qualifier("channelAdapters") adapters: List<ChannelAdapter>,
        renderer: NoticeRenderer,
        props: NotificationProperties,
        mapper: NoticeMapper,
    ): DeliveryService =
        DeliveryService(
            context,
            adapters,
            renderer,
            RetryPolicy(maxAttempts = props.notices.maxAttempts, firstDelay = Duration.ofSeconds(props.notices.firstRetrySeconds)),
            mapper,
        )

    @Bean
    fun preferenceExtras(
        firmSettings: FirmSettingsRepository,
        digests: DigestRepository,
        flags: FeatureFlags,
    ): PreferenceExtras = PreferenceExtras(firmSettings, digests, flags)

    @Bean
    fun preferenceService(
        context: NoticeContext,
        repository: PreferenceRepository,
        mapper: NoticeMapper,
        tx: TransactionRunner,
        extras: PreferenceExtras,
    ): PreferenceService = PreferenceService(context, repository, mapper, tx, extras)

    @Bean
    fun firmDefaultsService(
        context: NoticeContext,
        repository: FirmSettingsRepository,
        mapper: NoticeMapper,
        tx: TransactionRunner,
    ): FirmDefaultsService = FirmDefaultsService(context, repository, mapper, tx)

    @Bean
    fun controlsService(
        context: NoticeContext,
        mutes: MuteRepository,
        settings: FirmSettingsRepository,
        mapper: NoticeMapper,
        tx: TransactionRunner,
    ): ControlsService = ControlsService(context, mutes, settings, mapper, tx)

    @Bean
    fun digestComposer(
        templates: TemplateRepository,
        validator: ParamValidator,
        renderer: TemplateRenderer,
        links: LinkBuilder,
    ): DigestComposer = DigestComposer(templates, validator, renderer, links)

    @Bean
    fun digestPorts(
        providers: ChannelProviders,
        policy: EmailSendPolicy,
        composer: DigestComposer,
    ): DigestPorts = DigestPorts(providers.directory, providers.email, policy, composer)

    @Bean
    fun digestService(
        context: NoticeContext,
        digests: DigestRepository,
        ports: DigestPorts,
        flags: FeatureFlags,
        mapper: NoticeMapper,
    ): DigestService = DigestService(context, digests, ports, flags, mapper)

    @Bean
    fun deviceTokenService(
        repository: DeviceTokenRepository,
        cipher: TokenCipher,
        mapper: NoticeMapper,
        tx: TransactionRunner,
        clock: Clock,
    ): DeviceTokenService = DeviceTokenService(repository, cipher, mapper, tx, clock)

    @Bean
    fun inboxService(
        context: NoticeContext,
        renderer: NoticeRenderer,
        mapper: NoticeMapper,
    ): InboxService = InboxService(context, renderer, mapper)

    @Bean
    fun sentService(
        context: NoticeContext,
        renderer: NoticeRenderer,
        mapper: NoticeMapper,
    ): SentService = SentService(context, renderer, mapper)

    @Bean
    fun noticeCatalogueService(
        catalogue: CatalogueRepository,
        renderer: NoticeRenderer,
        texts: TextTemplates,
        links: LinkBuilder,
    ): NoticeCatalogueService = NoticeCatalogueService(catalogue, renderer, texts, links)

    @Bean
    fun notifyRequestedListener(
        json: ObjectMapper,
        requests: NoticeRequestService,
        deliveries: DeliveryService,
    ): NotifyRequestedListener = NotifyRequestedListener(json, requests, deliveries)
}

/** The providers behind the channel adapters, grouped so the adapter list is wired in one place. */
data class ChannelProviders(
    val directory: RecipientDirectory,
    val email: EmailSender,
    val push: PushSender,
    val sms: SmsSender,
    val viber: ViberSender,
    val suppression: SuppressionGate,
)

/** The readers the notice context is made of, grouped so the context bean stays short. */
data class NoticeReaders(
    val preferences: PreferenceReader,
    val scopes: FirmScopeReader,
    val policy: DeliveryPolicy,
)

/** The SMS and Viber senders, handed on together to [ChannelProviders]. */
data class TextSenders(
    val sms: SmsSender,
    val viber: ViberSender,
)

/** What the push channel needs besides the devices: the ticket store, the flag and the clock. */
class PushingSupport(
    val devices: DeviceTokenRepository,
    val cipher: TokenCipher,
    val tickets: PushTicketRepository,
    val flags: FeatureFlags,
    val clock: Clock,
)

/** Counters and time for the notice context. */
data class NoticeSupport(
    val metrics: NoticeMetrics,
    val clock: Clock,
)

/** The consumer of `notify.requested` and the delivery timer run only with `taxfiller.notification.notices.enabled` (off in tests). */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.notification.notices", name = ["enabled"], havingValue = "true", matchIfMissing = true)
class NoticeRuntimeConfig {
    @Bean
    fun deliveryScheduler(deliveries: DeliveryService): DeliveryScheduler = DeliveryScheduler(deliveries)

    @Bean
    fun pushReceiptScheduler(receipts: PushReceiptService): PushReceiptScheduler = PushReceiptScheduler(receipts)

    @Bean
    fun digestScheduler(digests: DigestService): DigestScheduler = DigestScheduler(digests)

    @Bean
    fun notifyRequestedConsumer(
        props: NotificationProperties,
        listener: NotifyRequestedListener,
    ): NotifyRequestedConsumer =
        NotifyRequestedConsumer(
            ConsumerRunner(
                props.nats.url,
                "notification-service-notices",
                NotifyContract.streamSpec,
                ConsumerSettings(NotifyContract.STREAM, props.notices.durable, NotifyContract.REQUESTED),
                listener::onEvent,
            ),
        )
}
