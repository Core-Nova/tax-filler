package bg.taxfiller.filing.config

import bg.taxfiller.filing.event.CaseUsageEvents
import bg.taxfiller.filing.event.NatsCaseUsageEvents
import bg.taxfiller.messaging.AuditEvents
import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.JetStreamCommandPublisher
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/**
 * Wiring: a lazily connecting publisher on the FILING stream (created if missing, left alone if it exists); the outbox
 * relay also publishes decision records (`audit.decision.v1`), so it makes sure of the AUDIT stream too.
 */
@Configuration
class UsageEventsConfig {
    @Bean
    fun usageClock(): Clock = Clock.systemUTC()

    @Bean(destroyMethod = "close")
    fun caseStreamPublisher(props: FilingProperties): JetStreamCommandPublisher =
        JetStreamCommandPublisher(
            props.natsUrl,
            "filing-service-usage",
            CaseEvents.streamSpec,
            listOf(AuditEvents.streamSpec, FirmErasureEvents.streamSpec),
        )

    @Bean
    fun caseUsageEvents(
        @Qualifier("caseStreamPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        clock: Clock,
    ): CaseUsageEvents = NatsCaseUsageEvents(publisher, json, clock)
}
