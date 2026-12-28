package bg.taxfiller.notification.config

import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.SmsSender
import bg.taxfiller.notification.client.ViberSender
import bg.taxfiller.notification.crypto.HmacEmailEventSignature
import bg.taxfiller.notification.crypto.HmacPhoneHasher
import bg.taxfiller.notification.event.TextRequestedConsumer
import bg.taxfiller.notification.event.TextRequestedListener
import bg.taxfiller.notification.mapper.TextDtoMapper
import bg.taxfiller.notification.mapper.TextMessageMapper
import bg.taxfiller.notification.mapper.TextTemplateYamlMapper
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.PhoneHasher
import bg.taxfiller.notification.model.TextTemplates
import bg.taxfiller.notification.repository.ClasspathTextTemplateRepository
import bg.taxfiller.notification.repository.JdbcTextCostRepository
import bg.taxfiller.notification.repository.JdbcTextPreferenceRepository
import bg.taxfiller.notification.repository.JdbcTextStopRepository
import bg.taxfiller.notification.repository.TextCostRepository
import bg.taxfiller.notification.repository.TextPreferenceRepository
import bg.taxfiller.notification.repository.TextStopRepository
import bg.taxfiller.notification.service.EmailEventSettings
import bg.taxfiller.notification.service.LinkBuilder
import bg.taxfiller.notification.service.TextCommandService
import bg.taxfiller.notification.service.TextCostService
import bg.taxfiller.notification.service.TextEventPorts
import bg.taxfiller.notification.service.TextEventService
import bg.taxfiller.notification.service.TextGate
import bg.taxfiller.notification.service.TextPreferenceService
import bg.taxfiller.notification.service.TextPrices
import bg.taxfiller.notification.service.channel.TextDelivery
import bg.taxfiller.notification.service.channel.TextProviders
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.io.ResourceLoader
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock
import java.time.Duration

/** The stores and the parts the text channels share (AF21). */
class TextParts(
    val gate: TextGate,
    val templates: TextTemplates,
    val costs: TextCostService,
)

/** Wiring of SMS and Viber texts (AF21): text catalogue, stop list, Viber opt-in, costs, the webhook and the command. */
@Configuration
class TextChannelConfig {
    @Bean
    fun textTemplates(resources: ResourceLoader): TextTemplates =
        ClasspathTextTemplateRepository(resources, TextTemplateYamlMapper()).templates()

    @Bean
    fun phoneHasher(props: NotificationProperties): PhoneHasher = HmacPhoneHasher(props.email.addressHashKey)

    @Bean
    fun textPreferenceRepository(jdbc: JdbcClient): TextPreferenceRepository = JdbcTextPreferenceRepository(jdbc)

    @Bean
    fun textStopRepository(jdbc: JdbcClient): TextStopRepository = JdbcTextStopRepository(jdbc)

    @Bean
    fun textCostRepository(jdbc: JdbcClient): TextCostRepository = JdbcTextCostRepository(jdbc)

    @Bean
    fun textGate(
        flags: FeatureFlags,
        preferences: TextPreferenceRepository,
        stops: TextStopRepository,
        hasher: PhoneHasher,
    ): TextGate = TextGate(flags, preferences, stops, hasher)

    @Bean
    fun textCostService(
        costs: TextCostRepository,
        props: NotificationProperties,
        flags: FeatureFlags,
        clock: Clock,
    ): TextCostService {
        val prices = TextPrices(props.texts.priceSms, props.texts.priceViber, props.texts.currency)
        return TextCostService(costs, prices, flags, clock)
    }

    @Bean
    fun textParts(
        gate: TextGate,
        templates: TextTemplates,
        costs: TextCostService,
    ): TextParts = TextParts(gate, templates, costs)

    @Bean
    fun textDelivery(
        directory: RecipientDirectory,
        sms: SmsSender,
        viber: ViberSender,
        links: LinkBuilder,
        parts: TextParts,
    ): TextDelivery = TextDelivery(directory, TextProviders(sms, viber), links, parts.gate, parts.templates, parts.costs)

    @Bean
    fun textCommandService(
        parts: TextParts,
        sms: SmsSender,
    ): TextCommandService = TextCommandService(parts.templates, sms, parts.gate, parts.costs)

    @Bean
    fun textMessageMapper(json: ObjectMapper): TextMessageMapper = TextMessageMapper(json)

    @Bean
    fun textEventPorts(
        props: NotificationProperties,
        mapper: TextMessageMapper,
        hasher: PhoneHasher,
    ): TextEventPorts = TextEventPorts(HmacEmailEventSignature(props.texts.eventsSecret), mapper, hasher)

    @Bean
    fun textEventService(
        ports: TextEventPorts,
        props: NotificationProperties,
        stops: TextStopRepository,
        tx: TransactionRunner,
        clock: Clock,
    ): TextEventService =
        TextEventService(
            ports,
            stops,
            tx,
            clock,
            EmailEventSettings(props.email.eventsMaxBytes, Duration.ofSeconds(props.email.eventsMaxSkewSeconds)),
        )

    @Bean
    fun textPreferenceService(
        preferences: TextPreferenceRepository,
        stops: TextStopRepository,
        hasher: PhoneHasher,
        directory: RecipientDirectory,
        clock: Clock,
    ): TextPreferenceService = TextPreferenceService(preferences, stops, hasher, directory, clock)

    @Bean
    fun textDtoMapper(): TextDtoMapper = TextDtoMapper()

    @Bean
    fun textRequestedListener(
        mapper: TextMessageMapper,
        service: TextCommandService,
    ): TextRequestedListener = TextRequestedListener(mapper, service)
}

/** The durable consumer of `notify.sms.requested` runs only with `taxfiller.notification.texts.commands-enabled` (off in tests). */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.notification.texts", name = ["commands-enabled"], havingValue = "true", matchIfMissing = true)
class TextCommandRuntimeConfig {
    @Bean
    fun textRequestedConsumer(
        props: NotificationProperties,
        listener: TextRequestedListener,
    ): TextRequestedConsumer =
        TextRequestedConsumer(
            ConsumerRunner(
                props.nats.url,
                "notification-service-texts",
                NotifyContract.streamSpec,
                ConsumerSettings(NotifyContract.STREAM, props.texts.durable, SMS_REQUESTED, maxDeliveries = SMS_MAX_DELIVERIES),
                listener::onEvent,
            ),
        )

    companion object {
        /** identity-service's phone verification code (AF21); stream NOTIFY takes `notify.>`. */
        const val SMS_REQUESTED = "notify.sms.requested"

        /** About two and a half minutes of retries: a code that comes later than that is of no use to anyone. */
        const val SMS_MAX_DELIVERIES = 5
    }
}
