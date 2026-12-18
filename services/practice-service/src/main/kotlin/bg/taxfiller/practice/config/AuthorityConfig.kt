package bg.taxfiller.practice.config

import bg.taxfiller.practice.event.AuthoritySweepScheduler
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.repository.AuthorityAlerts
import bg.taxfiller.practice.repository.JdbcAuthorityAlerts
import bg.taxfiller.practice.service.AuthoritySweepParts
import bg.taxfiller.practice.service.AuthoritySweepService
import bg.taxfiller.practice.service.FilingAuthorityService
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.RecordStore
import bg.taxfiller.records.AccessProjection
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import java.time.Clock

/** The authorities register's view and expiry sweep (AF33, flag `firm.authorities`). */
@Configuration
class AuthorityConfig {
    @Bean
    fun authorityAlerts(jdbc: JdbcClient): AuthorityAlerts = JdbcAuthorityAlerts(jdbc)

    @Bean
    fun authoritySweepParts(
        alerts: AuthorityAlerts,
        projection: AccessProjection,
        events: PracticeEventRecorder,
    ): AuthoritySweepParts = AuthoritySweepParts(alerts, projection, events)

    @Bean
    fun authoritySweepService(
        parts: AuthoritySweepParts,
        transactions: FirmTransactions,
        flags: FeatureFlags,
        clock: Clock,
    ): AuthoritySweepService = AuthoritySweepService(parts, transactions, flags, clock)

    @Bean
    fun filingAuthorityService(
        store: RecordStore,
        transactions: FirmTransactions,
        projection: AccessProjection,
        clock: Clock,
    ): FilingAuthorityService = FilingAuthorityService(store, transactions, projection, clock)
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.practice.authorities", name = ["sweep-enabled"], havingValue = "true", matchIfMissing = true)
class AuthoritySweepSchedulingConfig {
    @Bean
    fun authoritySweepScheduler(sweep: AuthoritySweepService): AuthoritySweepScheduler = AuthoritySweepScheduler(sweep)
}
