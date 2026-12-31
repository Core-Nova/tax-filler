package bg.taxfiller.practice.config

import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.service.ClientReferences
import bg.taxfiller.practice.service.LeadConversion
import bg.taxfiller.practice.service.LeadRules
import bg.taxfiller.practice.service.ProspectClosing
import bg.taxfiller.practice.service.RecordRules
import bg.taxfiller.practice.service.RecordStore
import bg.taxfiller.practice.service.RelatedPersonRules
import bg.taxfiller.records.AccessProjection
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/** The rules of leads and related people (AF39, flag `firm.crm`). */
@Configuration
class CrmConfig {
    @Bean
    fun leadConversion(
        store: RecordStore,
        shape: RecordDataShape,
        events: PracticeEventRecorder,
        clock: Clock,
    ): LeadConversion = LeadConversion(store, shape, events, clock)

    @Bean
    fun leadRules(
        projection: AccessProjection,
        conversion: LeadConversion,
        store: RecordStore,
        events: PracticeEventRecorder,
        clock: Clock,
    ): RecordRules = LeadRules(projection, conversion, ProspectClosing(store, events, clock))

    @Bean
    fun relatedPersonRules(
        store: RecordStore,
        clients: ClientReferences,
    ): RecordRules = RelatedPersonRules(clients, store.reader)
}
