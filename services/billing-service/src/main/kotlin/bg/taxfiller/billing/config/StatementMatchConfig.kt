package bg.taxfiller.billing.config

import bg.taxfiller.billing.client.HttpBankStatements
import bg.taxfiller.billing.client.HttpClientNames
import bg.taxfiller.billing.event.StatementEventsListener
import bg.taxfiller.billing.mapper.StatementMatchDtoMapper
import bg.taxfiller.billing.model.BearerTokenSource
import bg.taxfiller.billing.model.ClientNames
import bg.taxfiller.billing.model.FeatureFlags
import bg.taxfiller.billing.model.StatementSource
import bg.taxfiller.billing.repository.JdbcPayableInvoiceReader
import bg.taxfiller.billing.repository.JdbcStatementMatchRepository
import bg.taxfiller.billing.service.FirmTransactions
import bg.taxfiller.billing.service.PaymentService
import bg.taxfiller.billing.service.RecordStore
import bg.taxfiller.billing.service.StatementImportService
import bg.taxfiller.billing.service.StatementImportStores
import bg.taxfiller.billing.service.StatementMatchParts
import bg.taxfiller.billing.service.StatementMatchService
import bg.taxfiller.billing.service.StatementReads
import bg.taxfiller.contracts.document.DocumentRestClient
import bg.taxfiller.contracts.practice.PracticeRestClient
import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.BearerAuthFilter
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.client.RestClient
import org.springframework.web.servlet.HandlerInterceptor
import org.springframework.web.servlet.config.annotation.InterceptorRegistry
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer
import java.time.Clock

/** `billing.statement_matching` off for the caller's firm: the statement matching routes answer 404 (after `firm.billing`). */
class StatementMatchingFlagGate(
    private val flags: FeatureFlags,
) : HandlerInterceptor {
    override fun preHandle(
        request: HttpServletRequest,
        response: HttpServletResponse,
        handler: Any,
    ): Boolean {
        val principal = request.getAttribute(BearerAuthFilter.PRINCIPAL) as? Principal
        val firm = principal?.let { FirmClaims.firmClaim(it) }
        if (!flags.enabled(FeatureFlags.STATEMENT_MATCHING, firm, principal?.wsRoles.orEmpty())) throw NotFoundException()
        return true
    }
}

/**
 * Wiring of statement matching (AF41c): the stores, document-service's statement and practice-service's names read
 * with the caller's token (call map `billing-bank-statement`, `billing-client-names`), the services, the listener of
 * `document.statement_imported` and the flag gate on the module's routes.
 */
@Configuration
class StatementMatchConfig {
    @Bean
    fun statementMatchRepository(jdbc: JdbcClient): JdbcStatementMatchRepository = JdbcStatementMatchRepository(jdbc)

    /** The firm's own statement, read from document-service with the caller's token. */
    @Bean
    fun statementSource(props: BillingProperties): StatementSource =
        HttpBankStatements(DocumentRestClient(RestClient.builder().baseUrl(props.documentUrl.trimEnd('/')).build()))

    /** Client group and entity names, read from practice-service with the caller's token. */
    @Bean
    fun clientNames(props: BillingProperties): ClientNames {
        val practice = PracticeRestClient(RestClient.builder().baseUrl(props.practiceUrl.trimEnd('/')).build())
        return HttpClientNames(practice, practice)
    }

    @Bean
    fun statementImportService(
        flags: FeatureFlags,
        repository: JdbcStatementMatchRepository,
        transactions: FirmTransactions,
        clock: Clock,
    ): StatementImportService =
        StatementImportService(flags, StatementImportStores(repository, repository, repository), transactions, clock)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun statementMatchService(
        repository: JdbcStatementMatchRepository,
        jdbc: JdbcClient,
        store: RecordStore,
        payments: PaymentService,
        reads: StatementReads,
        transactions: FirmTransactions,
        clock: Clock,
    ): StatementMatchService =
        StatementMatchService(
            StatementMatchParts(repository, repository, JdbcPayableInvoiceReader(jdbc), store.reader, payments),
            reads,
            transactions,
            clock,
        )

    @Bean
    fun statementReads(
        statements: StatementSource,
        names: ClientNames,
        tokens: BearerTokenSource,
    ): StatementReads = StatementReads(statements, names, tokens)

    @Bean
    fun statementMatchDtoMapper(): StatementMatchDtoMapper = StatementMatchDtoMapper()

    /** `document.statement_imported` into the firm's own imports; like the other listeners it always exists. */
    @Bean
    fun statementEventsListener(
        imports: StatementImportService,
        json: ObjectMapper,
    ): StatementEventsListener = StatementEventsListener(imports, json)

    @Bean
    fun statementMatchingFlagGate(flags: FeatureFlags): WebMvcConfigurer =
        object : WebMvcConfigurer {
            override fun addInterceptors(registry: InterceptorRegistry) {
                registry
                    .addInterceptor(StatementMatchingFlagGate(flags))
                    .addPathPatterns(ROUTES)
                    .order(Ordered.HIGHEST_PRECEDENCE + 1)
            }
        }

    private companion object {
        val ROUTES = listOf("/v1/statement-matching/**", "/v1/statement-imports/**", "/v1/statement-matches/**")
    }
}
