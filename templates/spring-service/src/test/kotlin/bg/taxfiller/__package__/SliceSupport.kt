package bg.taxfiller.__package__

import bg.taxfiller.__package__.entity.NoteEntity
import bg.taxfiller.__package__.mapper.NoteDtoMapper
import bg.taxfiller.__package__.mapper.NoteEntityMapper
import bg.taxfiller.__package__.model.FeatureFlags
import bg.taxfiller.__package__.repository.NoteRepository
import bg.taxfiller.__package__.service.NoteService
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecorder
import bg.taxfiller.security.authz.PolicyDecider
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.concurrent.CopyOnWriteArrayList

/** Notes in memory, filtered by owner as the RLS policy would. */
class InMemoryNoteRepository : NoteRepository {
    private val rows = CopyOnWriteArrayList<NoteEntity>()

    override fun insert(note: NoteEntity) {
        rows.add(note)
    }

    override fun listByOwner(
        ownerId: String,
        limit: Int,
    ): List<NoteEntity> = rows.filter { it.ownerId == ownerId }.sortedByDescending { it.createdAt }.take(limit)

    override fun countByOwner(ownerId: String): Long = rows.count { it.ownerId == ownerId }.toLong()

    fun clear() = rows.clear()
}

/** Flags a test switches; everything starts off, as a flag missing from the registry would. */
class SwitchableFlags : FeatureFlags {
    val on: MutableSet<String> = mutableSetOf()

    override fun enabled(
        key: String,
        subject: String,
    ): Boolean = key in on
}

/** The decision records libs/web hands to the service's recorder (the outbox in production). */
class RecordedDecisions : DecisionRecorder {
    val records = CopyOnWriteArrayList<DecisionRecord>()

    override fun record(record: DecisionRecord) {
        records.add(record)
    }
}

/** No database in a slice test: the block runs as it is. */
class DirectTransactions : TransactionRunner {
    override fun <T> inTransaction(block: () -> T): T = block()
}

/** The beans the web slice needs besides the controller: tokens, the decision function, the recorder and the service. */
@TestConfiguration
class SliceBeans {
    @Bean
    fun testTokens(): TestTokens = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()

    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()

    @Bean
    fun recordedDecisions(): RecordedDecisions = RecordedDecisions()

    @Bean
    fun switchableFlags(): SwitchableFlags = SwitchableFlags()

    @Bean
    fun inMemoryNotes(): InMemoryNoteRepository = InMemoryNoteRepository()

    @Bean
    fun clock(): Clock = Clock.fixed(Instant.parse("2026-12-01T09:00:00Z"), ZoneOffset.UTC)

    @Bean
    fun noteDtoMapper(): NoteDtoMapper = NoteDtoMapper()

    @Bean
    fun noteService(
        notes: InMemoryNoteRepository,
        flags: SwitchableFlags,
        clock: Clock,
    ): NoteService = NoteService(notes, NoteEntityMapper(), flags, DirectTransactions(), clock)
}
