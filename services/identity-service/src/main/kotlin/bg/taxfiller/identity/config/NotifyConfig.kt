package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.NotifyClientClaimNotifier
import bg.taxfiller.identity.event.NotifyDelegationInvitationNotifier
import bg.taxfiller.identity.event.NotifyFirmInvitationNotifier
import bg.taxfiller.identity.event.NotifyPasswordResetNotifier
import bg.taxfiller.identity.event.NotifyPortalInvitationNotifier
import bg.taxfiller.identity.event.NotifyVerificationNotifier
import bg.taxfiller.identity.service.ClientClaimNotifier
import bg.taxfiller.identity.service.DelegationInvitationNotifier
import bg.taxfiller.identity.service.FirmInvitationNotifier
import bg.taxfiller.identity.service.PasswordResetNotifier
import bg.taxfiller.identity.service.PortalInvitationNotifier
import bg.taxfiller.identity.service.VerificationNotifier
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.NotifyContract
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/** Wiring for the email command: a lazily connecting publisher, so the service starts without NATS. */
@Configuration
class NotifyConfig {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    @Bean(destroyMethod = "close")
    fun notifyPublisher(props: IdentityProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.natsUrl, "identity-service", NotifyContract.streamSpec)

    @Bean
    fun verificationNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): VerificationNotifier = NotifyVerificationNotifier(publisher, json, props)

    @Bean
    fun passwordResetNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): PasswordResetNotifier = NotifyPasswordResetNotifier(publisher, json, props)

    @Bean
    fun delegationInvitationNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): DelegationInvitationNotifier = NotifyDelegationInvitationNotifier(publisher, json, props)

    @Bean
    fun firmInvitationNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): FirmInvitationNotifier = NotifyFirmInvitationNotifier(publisher, json, props)

    @Bean
    fun portalInvitationNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): PortalInvitationNotifier = NotifyPortalInvitationNotifier(publisher, json, props)

    @Bean
    fun clientClaimNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): ClientClaimNotifier = NotifyClientClaimNotifier(publisher, json, props)
}
