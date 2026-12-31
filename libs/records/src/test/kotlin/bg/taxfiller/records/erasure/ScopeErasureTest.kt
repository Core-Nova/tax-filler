package bg.taxfiller.records.erasure

import bg.taxfiller.common.ErasedScope
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmClientDeleted
import bg.taxfiller.messaging.FirmDeleted
import bg.taxfiller.messaging.FirmErasureAnswered
import bg.taxfiller.messaging.FirmErasureCompleted
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.FirmErasureRequested
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.messaging.KeptRecords
import bg.taxfiller.messaging.OutboxWriter
import bg.taxfiller.records.FirmScope
import bg.taxfiller.records.RecordsSchema
import com.fasterxml.jackson.databind.DeserializationFeature
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.dao.DataAccessException
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

/** A clock the test moves. */
private class MovingClock(
    var now: Instant,
) : Clock() {
    override fun instant() = now

    override fun getZone() = ZoneOffset.UTC

    override fun withZone(zone: java.time.ZoneId) = this
}

/** The deletion of a firm and of a client group against PostgreSQL, over two tables of a made-up service. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ScopeErasureTest {
    private val schema = "erasure_test_" + System.nanoTime().toString(36)
    private val dataSource =
        DriverManagerDataSource("jdbc:postgresql://localhost:5432/filing?currentSchema=$schema", "filing_svc", "dev-service")
    private val jdbc = JdbcClient.create(dataSource)
    private val tx = TransactionTemplate(DataSourceTransactionManager(dataSource))
    private val json: ObjectMapper =
        jacksonObjectMapper()
            .findAndRegisterModules()
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
    private val clock = MovingClock(Instant.parse("2027-01-10T10:00:00Z"))
    private val sent = mutableListOf<Pair<String, String>>()

    private val plan =
        ErasurePlan(
            listOf(ErasurePlan.ofRecords("note", "job_id", "job"), Erased("job", Erased.OF_CLIENT)) +
                ErasurePlan.MARK,
        )
    private var reasons = listOf<String>()
    private var failing = false
    private var byHand = 0
    private var named = listOf<UUID>()
    private var evidence = listOf(KeptRecords("evidence", 2))
    private val policy =
        object : ErasurePolicy {
            override fun reasonsAgainst(scope: ErasureScope) = reasons

            override fun afterMark(
                scope: ErasureScope,
                workspaceTaxpayers: List<UUID>,
            ) {
                named = workspaceTaxpayers
            }

            override fun deleteByHand(
                scope: ErasureScope,
                limit: Int,
            ): Map<String, Int> = if (byHand-- > 0) mapOf("announced" to 2) else emptyMap()

            override fun kept(scope: ErasureScope): List<KeptRecords> {
                check(!failing) { "the store is away" }
                return evidence
            }
        }
    private val erasure = service(ErasurePace())
    private val listener = FirmErasureListener(erasure, json)

    private val firm = UUID.randomUUID()
    private val other = UUID.randomUUID()
    private val gone = UUID.randomUUID()
    private val stays = UUID.randomUUID()

    private fun service(pace: ErasurePace) =
        ScopeErasureService(
            "made-up-service",
            plan,
            policy,
            ErasureParts(
                ErasureRuns(jdbc, json),
                tx,
                FirmScope(jdbc),
                OutboxWriter { _, subject, payload, _ -> sent += subject to payload },
                json,
                clock,
            ),
            pace,
        )

    @BeforeAll
    fun createSchema() {
        jdbc.sql("create schema $schema").update()
        jdbc.sql(ErasureSchema.TABLES).update()
        jdbc.sql("create table job (id uuid primary key, firm_id uuid not null, client_id uuid, title text not null)").update()
        jdbc.sql("create table note (id uuid primary key, firm_id uuid not null, job_id uuid not null, body text not null)").update()
        jdbc.sql(RecordsSchema.rowLevelSecurity("job")).update()
        jdbc.sql(RecordsSchema.rowLevelSecurity("note")).update()
        jdbc.sql("select guard_erased_scope('job', 'client_id')::text, guard_erased_scope('note')::text").query().listOfRows()
    }

    @AfterAll
    fun dropSchema() {
        jdbc.sql("drop schema if exists $schema cascade").update()
    }

    @BeforeEach
    fun seed() {
        reasons = emptyList()
        failing = false
        byHand = 0
        named = emptyList()
        evidence = listOf(KeptRecords("evidence", 2))
        clock.now = Instant.parse("2027-01-10T10:00:00Z")
        sent.clear()
        jdbc.sql("truncate scope_erasure, job, note").update()
        listOf(firm to gone, firm to stays, other to gone).forEach { (firm, client) -> repeat(3) { job(firm, client) } }
    }

    private fun <T : Any> inFirm(
        firm: UUID,
        work: () -> T,
    ): T =
        tx.execute {
            FirmScope(jdbc).bind(firm)
            work()
        }!!

    private fun job(
        firm: UUID,
        client: UUID?,
    ) = inFirm(firm) {
        val id = UUID.randomUUID()
        jdbc.sql("insert into job values (?, ?, ?, 'x')").params(id, firm, client).update()
        jdbc.sql("insert into note values (?, ?, ?, 'x')").params(UUID.randomUUID(), firm, id).update()
    }

    private fun counts(
        firm: UUID,
        client: UUID,
    ): Pair<Int, Int> =
        inFirm(firm) {
            jdbc
                .sql("select count(*), count(n.id) from job j left join note n on n.job_id = j.id where j.client_id = ?")
                .param(client)
                .query { rs, _ -> rs.getInt(1) to rs.getInt(2) }
                .single()
        }

    private fun deliver(
        subject: String,
        payload: Any,
    ) = listener.onEvent(Event(subject, json.writeValueAsBytes(payload), UUID.randomUUID().toString(), 1))

    private fun clientDeleted(request: UUID) =
        deliver(FirmErasureEvents.CLIENT_DELETED, FirmClientDeleted(UUID.randomUUID(), clock.now, firm, request, gone, 1))

    private fun firmDeleted(request: UUID) =
        deliver(FirmErasureEvents.FIRM_DELETED, FirmDeleted(UUID.randomUUID(), clock.now, firm, request, 1))

    private fun completions() =
        sent.filter { it.first == FirmErasureEvents.COMPLETED }.map { json.readValue(it.second, FirmErasureCompleted::class.java) }

    private fun answers() =
        sent.filter { it.first == FirmErasureEvents.ANSWERED }.map { json.readValue(it.second, FirmErasureAnswered::class.java) }

    @Test
    fun `the deletion of a client group removes its rows, leaves the others and confirms with counts`() {
        val request = UUID.randomUUID()
        clientDeleted(request)
        completions().shouldBeEmpty()
        erasure.runDue() shouldBe true

        counts(firm, gone) shouldBe (0 to 0)
        counts(firm, stays) shouldBe (3 to 3)
        counts(other, gone) shouldBe (3 to 3)
        val done = completions().single()
        done.requestId shouldBe request
        done.clientId shouldBe gone
        done.service shouldBe "made-up-service"
        done.deleted shouldBe mapOf("job" to 3L, "note" to 3L)
        done.kept shouldBe listOf(KeptRecords("evidence", 2))
        erasure.runDue() shouldBe false
    }

    @Test
    fun `the deletion of a firm removes every client group of it, and no other firm's`() {
        firmDeleted(UUID.randomUUID())
        erasure.runDue()
        counts(firm, gone) shouldBe (0 to 0)
        counts(firm, stays) shouldBe (0 to 0)
        counts(other, gone) shouldBe (3 to 3)
    }

    @Test
    fun `identity one release ahead is understood`() {
        val payload = json.writeValueAsString(FirmClientDeleted(UUID.randomUUID(), clock.now, firm, UUID.randomUUID(), gone, 1))
        listener.onEvent(FutureEvents.newerEvent(FirmErasureEvents.CLIENT_DELETED, payload))
        erasure.runDue() shouldBe true
        counts(firm, gone) shouldBe (0 to 0)
    }

    @Test
    fun `what a service deletes by hand is counted with the rest, and it hears whom the workspace held`() {
        byHand = 3
        val taxpayer = UUID.randomUUID()
        val payload = FirmDeleted(UUID.randomUUID(), clock.now, firm, UUID.randomUUID(), 1, listOf(taxpayer))
        deliver(FirmErasureEvents.FIRM_DELETED, payload)
        named shouldBe listOf(taxpayer)
        erasure.runDue()
        completions().single().deleted shouldBe mapOf("announced" to 6L, "job" to 6L, "note" to 6L)
    }

    @Test
    fun `an announcement that comes again only confirms again`() {
        val request = UUID.randomUUID()
        clientDeleted(request)
        clientDeleted(request)
        erasure.runDue()
        clientDeleted(request)
        completions().map { it.deleted }.distinct() shouldBe listOf(mapOf("job" to 3L, "note" to 3L))
        completions().size shouldBe 2
        erasure.runDue() shouldBe false
    }

    @Test
    fun `after the mark nothing of the client group can be written, before and after its rows are gone`() {
        clientDeleted(UUID.randomUUID())
        ErasedScope.causes(shouldThrow<DataAccessException> { job(firm, gone) }) shouldBe true
        ErasedScope.causes(
            shouldThrow<DataAccessException> {
                inFirm(
                    firm,
                ) { jdbc.sql("update job set title = 'y' where client_id = ?").param(gone).update() }
            },
        ) shouldBe true
        erasure.runDue()
        ErasedScope.causes(shouldThrow<DataAccessException> { job(firm, gone) }) shouldBe true
        counts(firm, gone) shouldBe (0 to 0)

        job(firm, stays)
        job(firm, null)
        job(other, gone)
    }

    @Test
    fun `the mark waits for a transaction that writes for the firm, and its rows go too`() {
        val request = UUID.randomUUID()
        val announced =
            inFirm(firm) {
                jdbc.sql("insert into job values (?, ?, ?, 'late')").params(UUID.randomUUID(), firm, gone).update()
                val waiting = CompletableFuture.runAsync { clientDeleted(request) }
                shouldThrow<java.util.concurrent.TimeoutException> { waiting.get(500, TimeUnit.MILLISECONDS) }
                waiting
            }
        announced.get(10, TimeUnit.SECONDS)
        erasure.runDue()
        completions().single().deleted["job"] shouldBe 4L
    }

    @Test
    fun `what stands against it is answered, and refuses the deletion even when it was announced`() {
        val request = UUID.randomUUID()
        reasons = listOf(ErasureReasons.LEGAL_HOLD)
        deliver(FirmErasureEvents.REQUESTED, FirmErasureRequested(UUID.randomUUID(), clock.now, firm, request, null, 4))
        firmDeleted(request)
        erasure.runDue() shouldBe false
        answers().map { it.round to it.reasons } shouldContainExactly listOf(4 to reasons, 1 to reasons)
        counts(firm, stays) shouldBe (3 to 3)
        job(firm, stays)

        reasons = emptyList()
        deliver(FirmErasureEvents.REQUESTED, FirmErasureRequested(UUID.randomUUID(), clock.now, firm, request, null, 5))
        answers().last().reasons shouldBe emptyList()
        firmDeleted(request)
        erasure.runDue() shouldBe true
        completions().size shouldBe 1
    }

    @Test
    fun `a pass deletes its share, the next one goes on, and the counts add up`() {
        val small = service(ErasurePace(batchSize = 2, batchesPerPass = 1))
        clientDeleted(UUID.randomUUID())
        var passes = 0
        while (completions().isEmpty() && passes++ < 20) small.runDue()
        completions().single().deleted shouldBe mapOf("job" to 3L, "note" to 3L)
        passes shouldBe 5
        counts(firm, stays) shouldBe (3 to 3)
    }

    @Test
    fun `a deletion that fails is tried again later, with nothing confirmed meanwhile`() {
        failing = true
        clientDeleted(UUID.randomUUID())
        erasure.runDue() shouldBe true
        completions().shouldBeEmpty()
        jdbc.sql("select last_error from scope_erasure").query(String::class.java).single() shouldBe "IllegalStateException"
        erasure.runDue() shouldBe false

        failing = false
        clock.now = clock.now.plus(Duration.ofMinutes(2))
        erasure.runDue() shouldBe true
        completions().size shouldBe 1
        clock.now = Instant.parse("2027-01-10T10:00:00Z")
    }

    @Test
    fun `what was kept is counted again every day, and identity hears when it is gone`() {
        clientDeleted(UUID.randomUUID())
        erasure.runDue()
        clock.now = clock.now.plus(Duration.ofDays(1))
        erasure.runDue() shouldBe true
        erasure.runDue() shouldBe false
        completions().size shouldBe 1

        evidence = emptyList()
        clock.now = clock.now.plus(Duration.ofDays(1))
        erasure.runDue() shouldBe true
        completions().map { it.kept.size } shouldBe listOf(1, 0)
        clock.now = clock.now.plus(Duration.ofDays(9))
        erasure.runDue() shouldBe false
    }

    @Test
    fun `the coverage check names a table without a rule and one without the trigger`() {
        ErasureCoverage(jdbc, tx, plan).problems().shouldBeEmpty()
        jdbc.sql("create table later (id uuid primary key, firm_id uuid not null, client_id uuid)").update()
        try {
            ErasureCoverage(jdbc, tx, plan).problems() shouldContainExactly
                listOf(
                    "later: no rule, say what the deletion of a firm does with it",
                    "later: no trigger refuse_erased_scope",
                    "later: guard_erased_scope without its client_id",
                )
        } finally {
            jdbc.sql("drop table later").update()
        }
    }
}
