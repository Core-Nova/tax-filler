package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.EmailCommandChannel
import bg.taxfiller.identity.event.NotifyClientClaimNotifier
import bg.taxfiller.identity.event.NotifyDelegationInvitationNotifier
import bg.taxfiller.identity.event.NotifyFirmInvitationNotifier
import bg.taxfiller.identity.event.NotifyPasswordResetNotifier
import bg.taxfiller.identity.event.NotifyPortalInvitationNotifier
import bg.taxfiller.identity.event.NotifyVerificationNotifier
import bg.taxfiller.identity.event.OutboxEmailChannel
import bg.taxfiller.identity.service.ClientClaimNotifier
import bg.taxfiller.identity.service.DelegationInvitationNotifier
import bg.taxfiller.identity.service.FirmInvitationNotifier
import bg.taxfiller.identity.service.PasswordResetNotifier
import bg.taxfiller.identity.service.PortalInvitationNotifier
import bg.taxfiller.identity.service.VerificationNotifier
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/**
 * Wiring for the e-mail command: every identity e-mail notifier (here, `ApprovalLinkConfig`, `BreakGlassConfig`,
 * `SecurityNoticeConfig`) writes to the identity outbox through [outboxEmailChannel] (OP18, OP21). The lazily connecting
 * `notifyPublisher` is left for the phone code text and the legal change notices, which publish themselves.
 */
@Configuration
class NotifyConfig {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean(destroyMethod = "close")
    fun notifyPublisher(props: IdentityProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.natsUrl, "identity-service", NotifyContract.streamSpec)

    /** OP18, OP21: e-mail commands stored in the identity outbox with the change that asks for them; the outbox relay publishes them. */
    @Bean
    fun outboxEmailChannel(
        @Qualifier("identityOutboxStore") outbox: OutboxStore,
        json: ObjectMapper,
        clock: Clock,
    ): EmailCommandChannel = OutboxEmailChannel(outbox, json, clock)

    @Bean
    fun verificationNotifier(
        @Qualifier("outboxEmailChannel") channel: EmailCommandChannel,
        props: IdentityProperties,
    ): VerificationNotifier = NotifyVerificationNotifier(channel, props)

    @Bean
    fun passwordResetNotifier(
        @Qualifier("outboxEmailChannel") channel: EmailCommandChannel,
        props: IdentityProperties,
    ): PasswordResetNotifier = NotifyPasswordResetNotifier(channel, props)

    @Bean
    fun delegationInvitationNotifier(
        @Qualifier("outboxEmailChannel") channel: EmailCommandChannel,
        props: IdentityProperties,
    ): DelegationInvitationNotifier = NotifyDelegationInvitationNotifier(channel, props)

    @Bean
    fun firmInvitationNotifier(
        @Qualifier("outboxEmailChannel") channel: EmailCommandChannel,
        props: IdentityProperties,
    ): FirmInvitationNotifier = NotifyFirmInvitationNotifier(channel, props)

    @Bean
    fun portalInvitationNotifier(
        @Qualifier("outboxEmailChannel") channel: EmailCommandChannel,
        props: IdentityProperties,
    ): PortalInvitationNotifier = NotifyPortalInvitationNotifier(channel, props)

    @Bean
    fun clientClaimNotifier(
        @Qualifier("outboxEmailChannel") channel: EmailCommandChannel,
        props: IdentityProperties,
    ): ClientClaimNotifier = NotifyClientClaimNotifier(channel, props)
}
