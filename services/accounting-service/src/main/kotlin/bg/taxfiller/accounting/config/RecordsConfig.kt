package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.model.ActiveFirmSource
import bg.taxfiller.accounting.model.BearerTokenSource
import bg.taxfiller.accounting.service.FirmTransactions
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.RecordSupport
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
import bg.taxfiller.web.authz.PermissionGuard
import com.fasterxml.jackson.annotation.JsonFormat
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer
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
import java.math.BigDecimal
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

/** The bearer token of the request on this thread, as it came in. */
class RequestBearerToken : BearerTokenSource {
    override fun current(): String? =
        (RequestContextHolder.getRequestAttributes() as? ServletRequestAttributes)
            ?.request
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
@EnableConfigurationProperties(AccountingProperties::class)
class RecordsConfig {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    /** Amounts are decimal strings, on the wire and in the JSON columns: no reader ever sees a binary number. */
    @Bean
    fun decimalStrings(): Jackson2ObjectMapperBuilderCustomizer =
        Jackson2ObjectMapperBuilderCustomizer { builder ->
            builder.postConfigurer { json ->
                json.configOverride(BigDecimal::class.java).setFormat(JsonFormat.Value.forShape(JsonFormat.Shape.STRING))
            }
        }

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
    fun recordSupport(
        transactions: FirmTransactions,
        clock: Clock,
        jdbc: JdbcClient,
        guard: PermissionGuard,
    ): RecordSupport = RecordSupport(transactions, clock, ActivityLog(jdbc), guard)

    @Bean
    fun idempotentCreates(
        jdbc: JdbcClient,
        clock: Clock,
        transactions: FirmTransactions,
    ): IdempotentCreates = IdempotentCreates(IdempotencyStore(jdbc, clock), transactions)

    @Bean
    fun activeFirmSource(): ActiveFirmSource = RequestActiveFirm()

    @Bean
    fun bearerTokenSource(): BearerTokenSource = RequestBearerToken()
}
