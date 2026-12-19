package bg.taxfiller.messaging

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

private class MemoryOutbox : OutboxStore {
    class Row(
        val message: OutboxMessage,
        var publishedAt: Instant? = null,
        var nextAttemptAt: Instant = Instant.EPOCH,
    )

    val rows = mutableListOf<Row>()

    override fun add(
        id: UUID,
        subject: String,
        payloadJson: String,
        createdAt: Instant,
    ) {
        rows += Row(OutboxMessage(id, subject, payloadJson, 0), nextAttemptAt = createdAt)
    }

    override fun claimDue(
        now: Instant,
        limit: Int,
    ) = rows.filter { it.publishedAt == null && !it.nextAttemptAt.isAfter(now) }.take(limit).map { it.message }

    override fun markPublished(
        id: UUID,
        at: Instant,
    ) {
        rows.first { it.message.id == id }.publishedAt = at
    }

    override fun markFailed(
        id: UUID,
        attempts: Int,
        nextAttemptAt: Instant,
    ) {
        val i = rows.indexOfFirst { it.message.id == id }
        rows[i] = Row(rows[i].message.copy(attempts = attempts), null, nextAttemptAt)
    }

    override fun purgePublishedBefore(cutoff: Instant): Int {
        val before = rows.size
        rows.removeIf { it.publishedAt?.isBefore(cutoff) == true }
        return before - rows.size
    }
}

private object Direct : TransactionRunner {
    override fun <T> inTransaction(block: () -> T): T = block()
}

private class Recording : CommandPublisher {
    val sent = mutableListOf<Pair<String, String>>()
    var failing = false

    override fun publish(
        subject: String,
        messageId: String,
        data: ByteArray,
    ) {
        if (failing) error("away")
        sent += subject to messageId
    }
}

class OutboxRelayTest {
    private val now = Instant.parse("2026-11-17T10:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)

    @Test
    fun `publishes due rows with the row id as message id, once`() {
        val store = MemoryOutbox()
        val a = UUID.randomUUID()
        val b = UUID.randomUUID()
        store.add(a, "user.deleted", "{}", now)
        store.add(b, "user.erasure_completed", "{}", now)
        val pub = Recording()
        val relay = OutboxRelay(store, pub, Direct, clock)
        relay.runOnce() shouldBe 2
        relay.runOnce() shouldBe 0
        pub.sent shouldContainExactly listOf("user.deleted" to a.toString(), "user.erasure_completed" to b.toString())
    }

    @Test
    fun `a failed publish is retried after a growing, capped backoff`() {
        val store = MemoryOutbox()
        store.add(UUID.randomUUID(), "user.deleted", "{}", now)
        val pub = Recording().apply { failing = true }
        val relay = OutboxRelay(store, pub, Direct, clock, OutboxSettings(baseBackoff = Duration.ofSeconds(5)))
        relay.runOnce() shouldBe 0
        store.rows[0].message.attempts shouldBe 1
        store.rows[0].nextAttemptAt shouldBe now.plusSeconds(5)
        relay.backoff(3) shouldBe Duration.ofSeconds(40)
        relay.backoff(30) shouldBe Duration.ofMinutes(15)
    }

    @Test
    fun `a failed publish is reported once with the subject and attempt count, never the payload or the id`() {
        val store = MemoryOutbox()
        val id = UUID.randomUUID()
        // test-quality: synthetic marker string standing for personal data in a payload, to prove it is not reported
        store.add(id, "user.deleted", """{"note":"payload-marker"}""", now)
        val reports = mutableListOf<Pair<Throwable, DeliveryFailure>>()
        val relay = OutboxRelay(store, Recording().apply { failing = true }, Direct, clock, failures = { e, f -> reports += e to f })
        relay.runOnce() shouldBe 0
        reports.map { it.second } shouldContainExactly listOf(DeliveryFailure("outbox", "outbox", "user.deleted", 1))
        reports
            .single()
            .second
            .toString()
            .contains("payload-marker") shouldBe false
        reports
            .single()
            .second
            .toString()
            .contains(id.toString()) shouldBe false
    }

    @Test
    fun `a pass that publishes everything reports nothing`() {
        val store = MemoryOutbox()
        store.add(UUID.randomUUID(), "user.deleted", "{}", now)
        val reports = mutableListOf<DeliveryFailure>()
        OutboxRelay(store, Recording(), Direct, clock, failures = { _, f -> reports += f }).runOnce() shouldBe 1
        reports shouldBe emptyList()
    }

    @Test
    fun `a failing pass is reported once, and a failing reporter changes nothing`() {
        val store = MemoryOutbox()
        val broken =
            object : TransactionRunner {
                override fun <T> inTransaction(block: () -> T): T = error("database away")
            }
        val reports = mutableListOf<DeliveryFailure>()
        OutboxRelay(store, Recording(), broken, clock, failures = { _, f -> reports += f }).runOnce() shouldBe 0
        reports shouldContainExactly listOf(DeliveryFailure("outbox", "outbox", "pass", 0))
        DeliveryFailures.install { _, _ -> error("tracker away") }
        try {
            OutboxRelay(store, Recording(), broken, clock).runOnce() shouldBe 0
        } finally {
            DeliveryFailures.install(null)
        }
    }
}
