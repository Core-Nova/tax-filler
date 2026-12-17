package bg.taxfiller.billing.config

import bg.taxfiller.billing.mapper.RecordRowMapper
import bg.taxfiller.billing.model.ActiveFirmSource
import bg.taxfiller.billing.model.BearerTokenSource
import bg.taxfiller.billing.repository.JdbcRecordRepository
import bg.taxfiller.billing.service.FirmTransactions
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.FirmScope
import bg.taxfiller.records.FirmScopedFacts
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.authz.FirmFacts
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.servlet.http.HttpServletRequest
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary
import org.springframework.http.HttpHeaders
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import org.springframework.web.context.request.RequestContextHolder
import org.springframework.web.context.request.ServletRequestAttributes
import java.time.Clock
import java.util.UUID

private fun currentRequest(): HttpServletRequest? = (RequestContextHolder.getRequestAttributes() as? ServletRequestAttributes)?.request

/** The active firm of the request on this thread (the verified token's `ws`, only with `ws_roles`), for the record loader. */
class RequestActiveFirm : ActiveFirmSource {
    override fun current(): UUID? {
        val principal = currentRequest()?.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal ?: return null
        return FirmClaims.firmOrNull(principal)
    }
}

/** The bearer token of the request on this thread (already verified), to read practice-service as the caller. */
class RequestBearerToken : BearerTokenSource {
    override fun current(): String? =
        currentRequest()
            ?.getHeader(HttpHeaders.AUTHORIZATION)
            ?.takeIf { it.startsWith(BEARER, ignoreCase = true) }
            ?.substring(BEARER.length)
            ?.trim()

    private companion object {
        const val BEARER = "Bearer "
    }
}

/** The record pattern (libs/records), the decision function and the firm-scoped storage it runs on. */
@Configuration
@EnableConfigurationProperties(BillingProperties::class)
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

    /** Client access, member status and the portal contacts' access (practice's events). */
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
    fun activeFirmSource(): ActiveFirmSource = RequestActiveFirm()

    @Bean
    fun bearerTokenSource(): BearerTokenSource = RequestBearerToken()
}
