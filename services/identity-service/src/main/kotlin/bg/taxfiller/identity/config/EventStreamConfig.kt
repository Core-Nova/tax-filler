package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.TaxpayerEvents
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.GrantEvents
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.messaging.NotifyContract
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * Wiring: a lazily connecting publisher on the IDENTITY stream (created if missing, left alone if it exists); the outbox
 * relay uses it, also for decision records (`audit.decision.v1` on the AUDIT stream), grant events (`identity.grant.*` on the
 * GRANTS stream) and firm events (`identity.firm.*`, `identity.member.*` on the MEMBERS stream) and taxpayer events (`identity.taxpayer.*` on the
 * TAXPAYERS stream, AC06) and the verification and password-reset e-mail commands (`notify.email.requested` on the NOTIFY
 * stream, OP18), all made sure of as well.
 */
@Configuration
class EventStreamConfig {
    @Bean(destroyMethod = "close")
    fun identityStreamPublisher(props: IdentityProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(
            props.natsUrl,
            "identity-service-usage",
            IdentityEvents.streamSpec,
            listOf(
                AuditEvents.streamSpec,
                GrantEvents.streamSpec,
                FirmEvents.streamSpec,
                TaxpayerEvents.streamSpec,
                NotifyContract.streamSpec,
            ),
        )
}
