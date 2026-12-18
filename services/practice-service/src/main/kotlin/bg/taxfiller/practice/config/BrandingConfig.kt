package bg.taxfiller.practice.config

import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.repository.BrandingStore
import bg.taxfiller.practice.repository.JdbcBrandingStore
import bg.taxfiller.practice.service.BrandingService
import bg.taxfiller.practice.service.FirmTransactions
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import java.time.Clock

/** A firm's portal branding (AF27, flag `firm.portal_branding`). */
@Configuration
class BrandingConfig {
    @Bean
    fun brandingStore(jdbc: JdbcClient): BrandingStore = JdbcBrandingStore(jdbc)

    @Bean
    fun brandingService(
        store: BrandingStore,
        transactions: FirmTransactions,
        flags: FeatureFlags,
        clock: Clock,
    ): BrandingService = BrandingService(store, transactions, flags, clock)
}
