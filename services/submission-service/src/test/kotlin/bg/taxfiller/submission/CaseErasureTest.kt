package bg.taxfiller.submission

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.security.TestTokens
import bg.taxfiller.submission.entity.PreparationEntity
import bg.taxfiller.submission.event.CaseErasureListener
import bg.taxfiller.submission.model.CaseErasure
import bg.taxfiller.submission.repository.CaseErasureRepository
import bg.taxfiller.submission.repository.PreparationRepository
import bg.taxfiller.submission.service.PreparationStore
import bg.taxfiller.web.ConflictException
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.dao.DataAccessException
import org.springframework.http.MediaType
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit

/**
 * The prepared copies of one return go when filing-service says so: `case.deleted` (every copy) and
 * `case.health_data_erased` (the copies of versions that may hold the deleted health data). Copies of other returns and
 * of the cleaned version stay, a copy of an erased version cannot be stored any more, and a redelivery changes nothing.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(SubmissionTestBeans::class)
class CaseErasureTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { SubmissionTestDatabase.url }
            registry.add("spring.flyway.default-schema") { SubmissionTestDatabase.schema }
        }

        const val DELETED = "case.deleted"
        const val ERASED = "case.health_data_erased"
    }

    @Autowired lateinit var listener: CaseErasureListener

    @Autowired lateinit var repository: PreparationRepository

    @Autowired lateinit var store: PreparationStore

    @Autowired lateinit var erasures: CaseErasureRepository

    @Autowired lateinit var transactions: PlatformTransactionManager

    @Autowired lateinit var filing: FakeFilingClient

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private fun copy(
        caseId: UUID,
        version: Int,
        taxpayer: UUID = UUID.randomUUID(),
    ) = PreparationEntity(
        id = UUID.randomUUID(),
        caseId = caseId,
        caseVersion = version,
        taxYear = 2026,
        currency = "EUR",
        rulePackVersion = "2026.0.4",
        taxpayerSub = taxpayer,
        preparedBy = taxpayer,
        idempotencyKey = null,
        snapshot = "{}",
        snapshotSha256 = "0".repeat(64),
        createdAt = Instant.parse("2026-12-09T10:00:00Z"),
    )

    private fun stored(
        caseId: UUID,
        version: Int,
    ): UUID = copy(caseId, version).also { store.add(it) shouldBe true }.id

    private fun payload(
        caseId: UUID,
        vararg extra: Pair<String, Any>,
    ): ByteArray =
        json.writeValueAsBytes(
            mapOf("eventId" to UUID.randomUUID(), "occurredAt" to "2027-01-10T08:00:00Z", "caseId" to caseId, "taxYear" to 2026) + extra,
        )

    private fun deliver(
        subject: String,
        data: ByteArray,
    ) = listener.onEvent(Event(subject, data, UUID.randomUUID().toString(), 1))

    @Test
    fun `a deleted case takes every prepared copy with it, another case keeps its own`() {
        val gone = UUID.randomUUID()
        val copies = listOf(stored(gone, 3), stored(gone, 5))
        val other = stored(UUID.randomUUID(), 3)

        repeat(2) { deliver(DELETED, payload(gone)) }

        copies.forEach { repository.find(it) shouldBe null }
        repository.find(other) shouldNotBe null
        shouldThrow<ConflictException> { store.add(copy(gone, 9)) }.code shouldBe "case_changed"
    }

    @Test
    fun `an applied health consent withdrawal deletes the copies of older versions only`() {
        val case = UUID.randomUUID()
        val old = stored(case, 3)
        val clean = stored(case, 4)
        val other = stored(UUID.randomUUID(), 3)

        repeat(2) { deliver(ERASED, payload(case, "preparedBefore" to 4, "documentIds" to emptyList<UUID>())) }

        repository.find(old) shouldBe null
        repository.find(clean) shouldNotBe null
        repository.find(other) shouldNotBe null
        // a preparation that read the return before the withdrawal and stores after it
        shouldThrow<ConflictException> { store.add(copy(case, 3)) }.code shouldBe "case_changed"
        store.add(copy(case, 5)) shouldBe true
    }

    @Test
    fun `a copy being stored while the erasure runs waits for it and is refused`() {
        val case = UUID.randomUUID()
        lateinit var storing: CompletableFuture<Boolean>
        TransactionTemplate(transactions).execute {
            erasures.lock(case)
            storing = CompletableFuture.supplyAsync { store.add(copy(case, 3)) }
            val deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos()
            while (waitingLocks() == 0 && System.nanoTime() < deadline) Thread.onSpinWait()
            storing.isDone shouldBe false
            erasures.markErased(CaseErasure(case, 4), Instant.parse("2027-01-10T08:00:00Z"))
            erasures.deletePreparations(CaseErasure(case, 4))
        }
        shouldThrow<ExecutionException> { storing.get(20, TimeUnit.SECONDS) }.cause!!::class shouldBe ConflictException::class
        repository.findByCaseVersion(case, 3) shouldBe null
    }

    private fun waitingLocks(): Int =
        jdbc
            .sql(
                "select count(*) from pg_locks l join pg_database d on d.oid = l.database " +
                    "where l.locktype = 'advisory' and not l.granted and d.datname = current_database()",
            ).query(Int::class.java)
            .single()

    @Test
    fun `an older event never lowers the version from which copies may be stored`() {
        val case = UUID.randomUUID()
        deliver(ERASED, payload(case, "preparedBefore" to 7))
        deliver(ERASED, payload(case, "preparedBefore" to 4))
        shouldThrow<ConflictException> { store.add(copy(case, 6)) }
        store.add(copy(case, 7)) shouldBe true
    }

    @Test
    fun `a return that held no health data keeps its copies, and an unusable event is dropped`() {
        val case = UUID.randomUUID()
        val kept = stored(case, 3)
        deliver(ERASED, payload(case, "documentIds" to listOf(UUID.randomUUID())))
        deliver(ERASED, "not json".toByteArray())
        deliver(ERASED, """{"caseId":"x","preparedBefore":9}""".toByteArray())
        deliver(ERASED, """{"caseId":"$case","preparedBefore":"many"}""".toByteArray())
        deliver(DELETED, """{"taxYear":2026}""".toByteArray())
        deliver("case.created", payload(case))
        repository.find(kept) shouldNotBe null
        // outside this path the copies are still immutable
        assertThrows<DataAccessException> { jdbc.sql("delete from preparation where id = ?").param(kept).update() }
    }

    @Test
    fun `the taxpayer named in the event narrows the deletion to that owner's copies`() {
        val case = UUID.randomUUID()
        val kept = stored(case, 3)
        deliver(ERASED, payload(case, "preparedBefore" to 4, "taxpayerId" to UUID.randomUUID()))
        repository.find(kept) shouldNotBe null
        deliver(ERASED, payload(case, "preparedBefore" to 4, "taxpayerId" to repository.find(kept)!!.taxpayerSub))
        repository.find(kept) shouldBe null
    }

    @Test
    fun `PV15b an event of a newer schema version with unknown fields is read like any other`() {
        val case = UUID.randomUUID()
        val old = stored(case, 1)
        listener.onEvent(FutureEvents.newerEvent(ERASED, payload(case, "preparedBefore" to 2).decodeToString()))
        repository.find(old) shouldBe null
    }

    @Test
    fun `the copy and its PDF are not found afterwards, and preparing the cleaned version builds a new one`() {
        val owner = UUID.randomUUID().toString()
        val auth = "Bearer ${tokens.user(owner)}"
        val case = filing.add(owner)
        val first = prepare(case, 3, auth, 201)

        deliver(ERASED, payload(case, "preparedBefore" to 4))

        listOf("", "/form.pdf").forEach { path ->
            mvc.get("/v1/preparations/$first$path") { header("Authorization", auth) }.andExpect { status { isNotFound() } }
        }
        prepare(case, 3, auth, 409)
        filing.cases[case]!!.version = 4
        prepare(case, 4, auth, 201) shouldNotBe first
    }

    private fun prepare(
        case: UUID,
        version: Int,
        auth: String,
        expected: Int,
    ): String {
        val response =
            mvc
                .post("/v1/preparations") {
                    header("Authorization", auth)
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"caseId":"$case","caseVersion":$version}"""
                }.andExpect { status { isEqualTo(expected) } }
                .andReturn()
                .response
        return json.readTree(response.contentAsString).path("id").asText()
    }
}
