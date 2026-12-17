package bg.taxfiller.practice.config

import bg.taxfiller.practice.mapper.RecordRowMapper
import bg.taxfiller.practice.model.ActiveFirmSource
import bg.taxfiller.practice.repository.JdbcRecordRepository
import bg.taxfiller.practice.service.FirmTransactions
import bg.taxfiller.practice.service.RecordStore
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.ActivityLog
import bg.taxfiller.records.FirmScope
import bg.taxfiller.records.FirmScopedFacts
import bg.taxfiller.records.IdempotencyStore
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.authz.FirmFacts
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.context.request.RequestContextHolder
import org.springframework.web.context.request.ServletRequestAttributes
import java.time.Clock
import java.util.UUID

/** The active firm of the request on this thread (the verified token's `ws`), for the record loader. */
class RequestActiveFirm : ActiveFirmSource {
    override fun current(): UUID? {
        val request = (RequestContextHolder.getRequestAttributes() as? ServletRequestAttributes)?.request ?: return null
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal ?: return null
        return FirmClaims.firmOrNull(principal)
    }
}

/** The record pattern (libs/records), the decision function and the firm-scoped storage it runs on. */
@Configuration
@EnableConfigurationProperties(PracticeProperties::class)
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

    /** Client access, member status and (this service owns it) the portal contacts' access. */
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

    @Bean
    fun recordRepository(jdbc: JdbcClient): JdbcRecordRepository = JdbcRecordRepository(jdbc)

    @Bean
    fun recordRowMapper(json: ObjectMapper): RecordRowMapper = RecordRowMapper(json)

    @Bean
    fun recordStore(
        repository: JdbcRecordRepository,
        rows: RecordRowMapper,
        jdbc: JdbcClient,
        clock: Clock,
    ): RecordStore = RecordStore(repository, repository, rows, ActivityLog(jdbc), IdempotencyStore(jdbc, clock))

    @Bean
    fun activeFirmSource(): ActiveFirmSource = RequestActiveFirm()
}
