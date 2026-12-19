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

/** A clock the test moves: the relay's backoff is measured on it, so no test waits. */
private class MovingClock(
    private var at: Instant,
) : Clock() {
    override fun getZone() = ZoneOffset.UTC

    override fun withZone(zone: java.time.ZoneId) = this

    override fun instant() = at

    fun advance(by: Duration) {
        at = at.plus(by)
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

    // Q09 (chaos checks): the bus is away for a while, rows pile up, and nothing is lost or repeated when it returns.
    @Test
    fun `a backlog built while the bus is away drains in creation order, once each, after it returns`() {
        val store = MemoryOutbox()
        val ids = (1..5).map { UUID.randomUUID() }
        ids.forEachIndexed { i, id -> store.add(id, "work.job.$i", "{}", now.plusSeconds(i.toLong())) }
        val moving = MovingClock(now.plusSeconds(10))
        val pub = Recording().apply { failing = true }
        val relay =
            OutboxRelay(store, pub, Direct, moving, OutboxSettings(batchSize = 2, baseBackoff = Duration.ofSeconds(5)), failures = {
                    _,
                    _,
                ->
            })

        // the bus is away for several passes: nothing is published, nothing is dropped, the first row backs off
        repeat(3) {
            relay.runOnce() shouldBe 0
            moving.advance(Duration.ofMinutes(20))
        }
        pub.sent shouldBe emptyList()
        store.rows.size shouldBe 5
        store.rows.none { it.publishedAt != null } shouldBe true
        (store.rows[0].message.attempts >= 3) shouldBe true

        // the bus returns: batches of two, oldest first, every row once
        pub.failing = false
        val passes = generateSequence { relay.runOnce().takeIf { it > 0 } }.toList()
        passes shouldContainExactly listOf(2, 2, 1)
        pub.sent.map { it.second } shouldContainExactly ids.map { it.toString() }
        pub.sent.map { it.first } shouldContainExactly (0..4).map { "work.job.$it" }
        relay.runOnce() shouldBe 0
    }

    @Test
    fun `a row inside its backoff is passed over, so order holds only once every backoff has run out`() {
        val store = MemoryOutbox()
        val first = UUID.randomUUID()
        val second = UUID.randomUUID()
        store.add(first, "work.job.first", "{}", now)
        store.add(second, "work.job.second", "{}", now.plusSeconds(1))
        val moving = MovingClock(now.plusSeconds(2))
        val pub = Recording().apply { failing = true }
        val relay = OutboxRelay(store, pub, Direct, moving, OutboxSettings(baseBackoff = Duration.ofSeconds(5)), failures = { _, _ -> })
        relay.runOnce() shouldBe 0
        pub.failing = false
        // the bus is back before the first row's backoff ends: the second row goes first (consumers deduplicate by id)
        relay.runOnce() shouldBe 1
        pub.sent.map { it.second } shouldContainExactly listOf(second.toString())
        moving.advance(Duration.ofSeconds(6))
        relay.runOnce() shouldBe 1
        pub.sent.map { it.second } shouldContainExactly listOf(second.toString(), first.toString())
    }
}
