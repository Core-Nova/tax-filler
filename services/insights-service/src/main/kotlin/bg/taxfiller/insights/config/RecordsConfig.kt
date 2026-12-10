package bg.taxfiller.insights.config

import bg.taxfiller.insights.service.FirmTransactions
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.FirmScope
import bg.taxfiller.records.FirmScopedFacts
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.web.authz.FirmFacts
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock

/** The firm scoping of libs/records (FirmScope, the access projection), the decision function and the clock. */
@Configuration
@EnableConfigurationProperties(InsightsProperties::class)
class RecordsConfig {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    /** The shared decision function (permission catalogue); libs/web builds the guard and the `@Requires` check on it. */
    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()

    @Bean
    fun transactionTemplate(transactions: PlatformTransactionManager): TransactionTemplate = TransactionTemplate(transactions)

    @Bean
    fun firmScope(jdbc: JdbcClient): FirmScope = FirmScope(jdbc)

    @Bean
    fun firmTransactions(
        tx: TransactionTemplate,
        scope: FirmScope,
    ): FirmTransactions = FirmTransactions(tx, scope)

    /** Client access, member status and the portal contacts' access (practice's and identity's events). */
    @Bean
    fun accessProjection(jdbc: JdbcClient): AccessProjection = AccessProjection(jdbc, portal = true)

    /** The guard's firm facts: the projection, read with the decision's firm bound (row-level security). */
    @Bean
    @Primary
    fun firmFacts(
        projection: AccessProjection,
        scope: FirmScope,
        tx: TransactionTemplate,
    ): FirmFacts = FirmScopedFacts(projection, scope, tx)
}
