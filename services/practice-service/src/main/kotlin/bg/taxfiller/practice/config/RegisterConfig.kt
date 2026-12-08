package bg.taxfiller.practice.config

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.service.ClientReferences
import bg.taxfiller.practice.service.IntakeFormRules
import bg.taxfiller.practice.service.KepRules
import bg.taxfiller.practice.service.PoaRules
import bg.taxfiller.practice.service.PortalAccessEffects
import bg.taxfiller.practice.service.PortalAccessRules
import bg.taxfiller.practice.service.RecordRules
import bg.taxfiller.practice.service.RecordStore
import bg.taxfiller.records.AccessProjection
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/** The rules of powers of attorney, the KEP register, intake forms and portal access (slice C). */
@Configuration
class RegisterConfig {
    @Bean
    fun poaRules(
        clients: ClientReferences,
        events: PracticeEventRecorder,
        clock: Clock,
    ): RecordRules = PoaRules(clients, events, clock)

    @Bean
    fun kepRules(
        store: RecordStore,
        clients: ClientReferences,
    ): RecordRules = KepRules(clients, store.reader)

    @Bean
    fun intakeFormRules(
        clients: ClientReferences,
        clock: Clock,
    ): RecordRules = IntakeFormRules(clients, clock)

    @Bean
    fun portalAccessRules(
        store: RecordStore,
        clients: ClientReferences,
        projection: AccessProjection,
        events: PracticeEventRecorder,
        clock: Clock,
    ): RecordRules = PortalAccessRules(clients, store.reader, PortalAccessEffects(projection, events, clock))
}
