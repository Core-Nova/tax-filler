package bg.taxfiller.audit

import bg.taxfiller.audit.repository.AuditErasure
import bg.taxfiller.audit.service.ChainVerificationService
import bg.taxfiller.audit.service.DecisionRecordService
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmClientDeleted
import bg.taxfiller.messaging.FirmDeleted
import bg.taxfiller.messaging.FirmErasureCompleted
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.KeptRecords
import bg.taxfiller.records.erasure.ErasureCoverage
import bg.taxfiller.records.erasure.FirmErasureListener
import bg.taxfiller.records.erasure.ScopeErasureService
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** V48 (ADR 0007): a deleted firm's access records stay, unchanged and still chained, and the confirmation says so. */
@SpringBootTest(properties = ["taxfiller.audit.nats.enabled=false", "taxfiller.audit.jobs.enabled=false"])
@Import(TestBeans::class)
class FirmErasureTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)

        /** A day no other test writes on. */
        private val DAY: LocalDate = LocalDate.of(2031, 3, 3)
    }

    @Autowired lateinit var records: DecisionRecordService

    @Autowired lateinit var chains: ChainVerificationService

    @Autowired lateinit var listener: FirmErasureListener

    @Autowired lateinit var erasure: ScopeErasureService

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var clock: MutableClock

    @Autowired lateinit var transactions: PlatformTransactionManager

    private val firm = UUID.randomUUID()
    private val client = UUID.randomUUID()

    private fun opened(client: UUID?) = records.append(record(someone()).copy(firmId = firm.toString(), clientId = client?.toString()))

    private fun announce(
        subject: String,
        payload: Any,
    ) {
        listener.onEvent(Event(subject, json.writeValueAsBytes(payload), someone(), 1))
        erasure.runDue()
    }

    private fun confirmation(request: UUID): FirmErasureCompleted =
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload ->> 'requestId' = ?")
            .params(FirmErasureEvents.COMPLETED, request.toString())
            .query(String::class.java)
            .single()
            .let { json.readValue(it, FirmErasureCompleted::class.java) }

    @Test
    fun `every table has a rule`() {
        ErasureCoverage(jdbc, TransactionTemplate(transactions), AuditErasure.PLAN).problems() shouldBe emptyList()
    }

    @Test
    fun `the records of a deleted client group and firm stay for their period, and later ones are still taken`() {
        clock.now = DAY.atTime(12, 0).toInstant(ZoneOffset.UTC)
        opened(client)
        opened(client)
        opened(null)

        val ofClient = UUID.randomUUID()
        announce(FirmErasureEvents.CLIENT_DELETED, FirmClientDeleted(UUID.randomUUID(), clock.now, firm, ofClient, client, 1))
        val until = LocalDate.of(DAY.year + 6, 1, 1)
        confirmation(ofClient).kept shouldBe listOf(KeptRecords("access_log", 2, until))
        confirmation(ofClient).deleted shouldBe emptyMap()

        val ofFirm = UUID.randomUUID()
        announce(FirmErasureEvents.FIRM_DELETED, FirmDeleted(UUID.randomUUID(), clock.now, firm, ofFirm, 1))
        confirmation(ofFirm).kept shouldBe listOf(KeptRecords("access_log", 3, until))

        opened(client)
        chains.verify(DAY).let { it.ok to it.records } shouldBe (true to 4L)
    }

    @Test
    fun `a firm nobody has records of keeps nothing`() {
        val request = UUID.randomUUID()
        announce(FirmErasureEvents.FIRM_DELETED, FirmDeleted(UUID.randomUUID(), clock.now, UUID.randomUUID(), request, 1))
        confirmation(request).kept shouldBe emptyList()
    }
}
