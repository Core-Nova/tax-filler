package bg.taxfiller.practice.config

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.service.ClientReferences
import bg.taxfiller.practice.service.IntakeFormRules
import bg.taxfiller.practice.service.KepRules
import bg.taxfiller.practice.service.PoaRules
import bg.taxfiller.practice.service.RecordRules
import bg.taxfiller.practice.service.RecordStore
import bg.taxfiller.practice.service.SigningNotices
import bg.taxfiller.records.AccessProjection
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/** The rules of powers of attorney, the KEP register and intake forms (slice C). */
@Configuration
class RegisterConfig {
    @Bean
    fun poaRules(
        clients: ClientReferences,
        events: PracticeEventRecorder,
        clock: Clock,
        projection: AccessProjection,
        notices: SigningNotices,
    ): RecordRules = PoaRules(clients, events, clock, projection, notices)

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
}
