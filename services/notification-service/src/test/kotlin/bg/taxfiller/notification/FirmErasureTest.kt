package bg.taxfiller.notification

import bg.taxfiller.notification.repository.NotificationErasure
import bg.taxfiller.records.erasure.ErasureBeans
import bg.taxfiller.records.erasure.ErasureCoverage
import bg.taxfiller.records.erasure.ErasureScenario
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

/**
 * V48 (ADR 0007): the deletion of a firm and of a client group over the whole schema. A table added later fails the first
 * test until [NotificationErasure] says what happens to it.
 */
@SpringBootTest(properties = ["taxfiller.notification.nats.enabled=false"])
@Import(TestBeans::class)
class FirmErasureTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { TestDatabase.url }
            registry.add("spring.flyway.default-schema") { TestDatabase.schema }
            registry.add("taxfiller.notification.erasure.enabled") { "false" }
        }

        /** What the real schema wants of a row beyond its types, and the links that are no foreign keys. Made-up values. */
        private val SEEDS =
            mapOf(
                "notification_delivery.channel" to "'in_app'",
                "notification_delivery.status" to "'sent'",
                "notification_delivery.refs" to "jsonb_build_object('clientId', {client})",
                "notification_mute.kind" to "'client'",
                "notification_mute.source_id" to "{client}",
                "notification_firm_default.channel" to "'in_app'",
                "outbox_event.payload" to "jsonb_build_object('firmId', {firm}, 'clientId', {client})",
                "outbox_event.created_at" to "timestamptz '2020-01-02 08:00+00'",
            )
    }

    @Autowired lateinit var listener: FirmErasureListener

    @Autowired lateinit var erasure: ScopeErasureService

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var transactions: PlatformTransactionManager

    private val coverage by lazy { ErasureCoverage(jdbc, TransactionTemplate(transactions), NotificationErasure.PLAN, SEEDS) }
    private val scenario by lazy { ErasureScenario(coverage, ErasureBeans(listener, erasure, jdbc, json)) }

    @Test
    fun `every table has a rule, and every table of a firm refuses rows of a deleted one`() {
        coverage.problems() shouldBe emptyList()
    }

    @Test
    fun `the deletion of a client group empties every table of it and nothing else, and nothing comes back`() {
        scenario.clientGroup() shouldBe emptyList()
    }

    @Test
    fun `the deletion of a firm empties every table of it and nothing else, and nothing comes back`() {
        scenario.firm() shouldBe emptyList()
    }
}
