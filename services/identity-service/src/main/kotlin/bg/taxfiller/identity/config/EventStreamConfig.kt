package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.messaging.IdentityEvents
import bg.taxfiller.messaging.JetStreamCommandPublisher
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Wiring: a lazily connecting publisher on the IDENTITY stream (created if missing, left alone if it exists); the outbox relay uses it. */
@Configuration
class EventStreamConfig {
    @Bean(destroyMethod = "close")
    fun identityStreamPublisher(props: IdentityProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(props.natsUrl, "identity-service-usage", IdentityEvents.streamSpec)
}
