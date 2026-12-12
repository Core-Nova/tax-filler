package bg.taxfiller.notification.config

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.crypto.HmacAddressHasher
import bg.taxfiller.notification.crypto.HmacEmailEventSignature
import bg.taxfiller.notification.crypto.HmacUnsubscribeTokens
import bg.taxfiller.notification.mapper.EmailEventMapper
import bg.taxfiller.notification.model.AddressHasher
import bg.taxfiller.notification.model.FeatureFlags
import bg.taxfiller.notification.model.SuppressionGate
import bg.taxfiller.notification.model.UnsubscribeTokens
import bg.taxfiller.notification.repository.EmailPreferenceRepository
import bg.taxfiller.notification.repository.ErasureRepository
import bg.taxfiller.notification.repository.JdbcEmailPreferenceRepository
import bg.taxfiller.notification.repository.JdbcSuppressionRepository
import bg.taxfiller.notification.repository.MessageLogRepository
import bg.taxfiller.notification.repository.SuppressionRepository
import bg.taxfiller.notification.service.EmailEventPorts
import bg.taxfiller.notification.service.EmailEventService
import bg.taxfiller.notification.service.EmailEventSettings
import bg.taxfiller.notification.service.EmailPreferenceService
import bg.taxfiller.notification.service.EmailSendPolicy
import bg.taxfiller.notification.service.SuppressionService
import bg.taxfiller.notification.service.UnsubscribeLinks
import bg.taxfiller.notification.service.UnsubscribeService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock
import java.time.Duration

/** Wiring of the suppression list, the delivery webhook and one-click unsubscribe (U11, U12). */
@Configuration
class EmailPolicyConfig {
    @Bean
    fun addressHasher(props: NotificationProperties): AddressHasher = HmacAddressHasher(props.email.addressHashKey)

    @Bean
    fun unsubscribeTokens(
        props: NotificationProperties,
        clock: Clock,
    ): UnsubscribeTokens = HmacUnsubscribeTokens(props.email.unsubscribeSecret, clock, Duration.ofDays(props.email.unsubscribeDays))

    @Bean
    fun suppressionRepository(jdbc: JdbcClient): SuppressionRepository = JdbcSuppressionRepository(jdbc)

    @Bean
    fun emailPreferenceRepository(jdbc: JdbcClient): EmailPreferenceRepository = JdbcEmailPreferenceRepository(jdbc)

    @Bean
    fun suppressionGate(
        repository: SuppressionRepository,
        hasher: AddressHasher,
        flags: FeatureFlags,
    ): SuppressionGate = SuppressionService(repository, hasher, flags)

    @Bean
    fun unsubscribeLinks(
        props: NotificationProperties,
        tokens: UnsubscribeTokens,
    ): UnsubscribeLinks = UnsubscribeLinks(tokens, props.email.publicBase)

    @Bean
    fun emailSendPolicy(
        suppression: SuppressionGate,
        preferences: EmailPreferenceRepository,
        links: UnsubscribeLinks,
        flags: FeatureFlags,
    ): EmailSendPolicy = EmailSendPolicy(suppression, preferences, links, flags)

    @Bean
    fun emailEventService(
        props: NotificationProperties,
        suppressions: SuppressionRepository,
        parts: EmailEventParts,
        clock: Clock,
    ): EmailEventService =
        EmailEventService(
            EmailEventPorts(HmacEmailEventSignature(props.email.eventsSecret), EmailEventMapper(parts.json), parts.hasher),
            suppressions,
            parts.messageLog,
            parts.tx,
            clock,
            EmailEventSettings(props.email.eventsMaxBytes, Duration.ofSeconds(props.email.eventsMaxSkewSeconds)),
        )

    @Bean
    fun emailEventParts(
        json: ObjectMapper,
        hasher: AddressHasher,
        messageLog: MessageLogRepository,
        tx: TransactionRunner,
    ): EmailEventParts = EmailEventParts(json, hasher, messageLog, tx)

    @Bean
    fun unsubscribeService(
        tokens: UnsubscribeTokens,
        preferences: EmailPreferenceRepository,
        erasures: ErasureRepository,
        flags: FeatureFlags,
        clock: Clock,
    ): UnsubscribeService = UnsubscribeService(tokens, preferences, erasures, flags, clock)

    @Bean
    fun emailPreferenceService(
        preferences: EmailPreferenceRepository,
        flags: FeatureFlags,
        clock: Clock,
    ): EmailPreferenceService = EmailPreferenceService(preferences, flags, clock)
}

/** What the webhook service takes besides its settings and storage, grouped so the bean stays short. */
data class EmailEventParts(
    val json: ObjectMapper,
    val hasher: AddressHasher,
    val messageLog: MessageLogRepository,
    val tx: TransactionRunner,
)
