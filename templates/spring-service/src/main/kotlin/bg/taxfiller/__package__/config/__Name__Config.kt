package bg.taxfiller.__package__.config

import bg.taxfiller.__package__.mapper.NoteDtoMapper
import bg.taxfiller.__package__.mapper.NoteEntityMapper
import bg.taxfiller.__package__.model.FeatureFlags
import bg.taxfiller.__package__.repository.JdbcNoteRepository
import bg.taxfiller.__package__.repository.NoteRepository
import bg.taxfiller.__package__.service.NoteService
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.PolicyDecider
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock

/** [TransactionRunner] over a transaction template: services start transactions without knowing Spring. */
class TemplateTransactionRunner(
    private val template: TransactionTemplate,
) : TransactionRunner {
    @Suppress("UNCHECKED_CAST")
    override fun <T> inTransaction(block: () -> T): T = template.execute { block() } as T
}

/** Wires interfaces to implementations: the decision function, the repository, the mappers and the service. */
@Configuration
@EnableConfigurationProperties(__Name__Properties::class)
class __Name__Config {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    /** The catalogue's decision function; libs/web enforces `@Requires` with it and records every decision. */
    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()

    @Bean
    fun noteRepository(jdbc: JdbcClient): NoteRepository = JdbcNoteRepository(jdbc)

    @Bean
    fun noteEntityMapper(): NoteEntityMapper = NoteEntityMapper()

    @Bean
    fun noteDtoMapper(): NoteDtoMapper = NoteDtoMapper()

    @Bean
    fun noteService(
        notes: NoteRepository,
        mapper: NoteEntityMapper,
        flags: FeatureFlags,
        transactions: PlatformTransactionManager,
        clock: Clock,
    ): NoteService = NoteService(notes, mapper, flags, TemplateTransactionRunner(TransactionTemplate(transactions)), clock)
}
