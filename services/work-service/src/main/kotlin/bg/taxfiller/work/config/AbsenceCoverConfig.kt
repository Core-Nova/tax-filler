package bg.taxfiller.work.config

import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.work.event.AbsenceCoverScheduler
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.repository.AbsenceCoverStore
import bg.taxfiller.work.repository.JdbcAbsenceCoverStore
import bg.taxfiller.work.service.AbsenceCoverPorts
import bg.taxfiller.work.service.AbsenceCoverService
import bg.taxfiller.work.service.RecordCore
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling

/** Absence and cover for tasks (AF05, flag `firm.absence_cover`): the store, the service and its sweep. */
@Configuration
class AbsenceCoverConfig {
    @Bean
    fun absenceCoverStore(jdbc: JdbcClient): AbsenceCoverStore = JdbcAbsenceCoverStore(jdbc)

    @Bean
    fun absenceCoverService(
        core: RecordCore,
        store: AbsenceCoverStore,
        absences: AbsenceProjection,
        flags: FeatureFlags,
        json: ObjectMapper,
    ): AbsenceCoverService = AbsenceCoverService(core, AbsenceCoverPorts(store, absences, flags, json))
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.work.automations", name = ["sweep-enabled"], havingValue = "true", matchIfMissing = true)
class AbsenceCoverSchedulingConfig {
    @Bean
    fun absenceCoverScheduler(cover: AbsenceCoverService): AbsenceCoverScheduler = AbsenceCoverScheduler(cover)
}
