package bg.taxfiller.notification.config

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.client.EmailSender
import bg.taxfiller.notification.client.ExpoPushSender
import bg.taxfiller.notification.client.HttpExpoTransport
import bg.taxfiller.notification.client.LogOnlyPushSender
import bg.taxfiller.notification.client.LogOnlySmsSender
import bg.taxfiller.notification.client.LogOnlyViberSender
import bg.taxfiller.notification.client.NoRecipientDirectory
import bg.taxfiller.notification.client.PushSender
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.SmsSender
import bg.taxfiller.notification.client.ViberSender
import bg.taxfiller.notification.crypto.AesGcmTokenCipher
import bg.taxfiller.notification.crypto.TokenKeys
import bg.taxfiller.notification.crypto.UnavailableTokenCipher
import bg.taxfiller.notification.event.DeliveryScheduler
import bg.taxfiller.notification.event.NotifyRequestedConsumer
import bg.taxfiller.notification.event.NotifyRequestedListener
import bg.taxfiller.notification.mapper.CatalogueYamlMapper
import bg.taxfiller.notification.mapper.NoticeMapper
import bg.taxfiller.notification.mapper.NotificationDtoMapper
import bg.taxfiller.notification.metrics.MicrometerNoticeMetrics
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.NoticeMetrics
import bg.taxfiller.notification.model.SuppressionGate
import bg.taxfiller.notification.model.TokenCipher
import bg.taxfiller.notification.repository.CatalogueRepository
import bg.taxfiller.notification.repository.ClasspathCatalogueRepository
import bg.taxfiller.notification.repository.DeliveryRepository
import bg.taxfiller.notification.repository.DeviceTokenRepository
import bg.taxfiller.notification.repository.JdbcDeliveryRepository
import bg.taxfiller.notification.repository.JdbcDeviceTokenRepository
import bg.taxfiller.notification.repository.JdbcPreferenceRepository
import bg.taxfiller.notification.repository.PreferenceRepository
import bg.taxfiller.notification.service.DeliveryService
import bg.taxfiller.notification.service.DeviceTokenService
import bg.taxfiller.notification.service.InboxService
import bg.taxfiller.notification.service.LinkBuilder
import bg.taxfiller.notification.service.NoticeContext
import bg.taxfiller.notification.service.NoticeRenderer
import bg.taxfiller.notification.service.NoticeRequestService
import bg.taxfiller.notification.service.PreferenceReader
import bg.taxfiller.notification.service.PreferenceService
import bg.taxfiller.notification.service.RetryPolicy
import bg.taxfiller.notification.service.TemplateRenderer
import bg.taxfiller.notification.service.channel.ChannelAdapter
import bg.taxfiller.notification.service.channel.EmailChannel
import bg.taxfiller.notification.service.channel.InAppChannel
import bg.taxfiller.notification.service.channel.PushChannel
import bg.taxfiller.notification.service.channel.SmsChannel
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
    fun deviceTokenRepository(jdbc: JdbcClient): DeviceTokenRepository = JdbcDeviceTokenRepository(jdbc)

    @Bean
    fun deliveryRepository(jdbc: JdbcClient): DeliveryRepository = JdbcDeliveryRepository(jdbc)

    @Bean
    fun noticeMapper(json: ObjectMapper): NoticeMapper = NoticeMapper(json)

    @Bean
    fun notificationDtoMapper(): NotificationDtoMapper = NotificationDtoMapper()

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
    fun recipientDirectory(): RecipientDirectory = NoRecipientDirectory()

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
    fun smsSender(): SmsSender = LogOnlySmsSender()

    @Bean
    fun viberSender(): ViberSender = LogOnlyViberSender()

    @Bean
    fun linkBuilder(props: NotificationProperties): LinkBuilder = LinkBuilder(props.notices.webBase, props.notices.appScheme)

    @Bean
    fun channelAdapters(
        providers: ChannelProviders,
        devices: DeviceTokenRepository,
        cipher: TokenCipher,
        renderer: TemplateRenderer,
        links: LinkBuilder,
    ): List<ChannelAdapter> =
        listOf(
            InAppChannel(),
            EmailChannel(providers.directory, providers.email, renderer, links, providers.suppression),
            PushChannel(devices, cipher, providers.push, links),
            SmsChannel(providers.directory, providers.sms, links),
            ViberChannel(providers.directory, providers.viber, links),
        )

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
    fun noticeContext(
        catalogue: CatalogueRepository,
        preferences: PreferenceRepository,
        deliveries: DeliveryRepository,
        mapper: NoticeMapper,
        support: NoticeSupport,
    ): NoticeContext = NoticeContext(catalogue, PreferenceReader(preferences, mapper), deliveries, support.metrics, support.clock)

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
    ): NoticeRequestService = NoticeRequestService(context, flags, mapper)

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
    fun preferenceService(
        context: NoticeContext,
        repository: PreferenceRepository,
        mapper: NoticeMapper,
        tx: TransactionRunner,
    ): PreferenceService = PreferenceService(context, repository, mapper, tx)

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

/** The SMS and Viber senders, handed on together to [ChannelProviders]. */
data class TextSenders(
    val sms: SmsSender,
    val viber: ViberSender,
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
