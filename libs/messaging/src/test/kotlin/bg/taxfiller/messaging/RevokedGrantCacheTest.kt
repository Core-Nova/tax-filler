package bg.taxfiller.messaging

import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.nats.client.Connection
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

/** The revoked-grant cache (PV11): what it keeps, for how long, and the feed that fills it from NATS. */
class RevokedGrantCacheTest {
    private val start: Instant = Instant.parse("2026-03-01T12:00:00Z")

    private class MovableClock(
        var now: Instant,
    ) : Clock() {
        override fun getZone(): ZoneOffset = ZoneOffset.UTC

        override fun withZone(zone: java.time.ZoneId?): Clock = this

        override fun instant(): Instant = now
    }

    @Test
    fun `a revoked grant is kept until its planned end`() {
        val clock = MovableClock(start)
        val cache = RevokedGrantCache(clock)
        cache.record("g-1", start, start.plusSeconds(600))
        cache.ids() shouldContainExactly setOf("g-1")
        clock.now = start.plusSeconds(600)
        cache.ids().shouldBeEmpty()
    }

    @Test
    fun `an entry is never kept longer than 24 hours after the revocation`() {
        val clock = MovableClock(start)
        val cache = RevokedGrantCache(clock)
        cache.record("g-1", start, start.plus(Duration.ofDays(90)))
        clock.now = start.plus(Duration.ofHours(24)).minusSeconds(1)
        cache.ids() shouldContainExactly setOf("g-1")
        clock.now = start.plus(Duration.ofHours(24))
        cache.ids().shouldBeEmpty()
    }

    @Test
    fun `an event of a newer schema version with unknown fields is kept`() {
        val cache = RevokedGrantCache(MovableClock(start))
        val body = """{"grantId":"g-new","occurredAt":"2026-03-01T11:59:00Z","expiresAt":"2026-06-30T00:00:00Z","reason":"revoked"}"""
        cache.recordEvent(FutureEvents.newer(GrantEvents.REVOKED, body)) shouldBe true
        cache.ids() shouldContainExactly setOf("g-new")
    }

    @Test
    fun `a grant that already ended is not kept`() {
        val cache = RevokedGrantCache(MovableClock(start))
        cache.record("g-1", start.minusSeconds(60), start.minusSeconds(1))
        cache.ids().shouldBeEmpty()
    }

    @Test
    fun `reads the event payload with ISO or numeric times and drops anything else`() {
        val cache = RevokedGrantCache(MovableClock(start))
        cache.recordEvent(payload("g-iso", "\"2026-03-01T11:59:00Z\"", "\"2026-06-30T00:00:00Z\"")) shouldBe true
        cache.recordEvent(payload("g-num", "1772366340.5", "1782777600")) shouldBe true
        cache.recordEvent("not json".toByteArray()) shouldBe false
        cache.recordEvent("""{"grantId":"g-x"}""".toByteArray()) shouldBe false
        cache.ids() shouldContainExactly setOf("g-iso", "g-num")
    }

    private fun payload(
        grantId: String,
        occurredAt: String,
        expiresAt: String,
    ) = """{"grantId":"$grantId","occurredAt":$occurredAt,"expiresAt":$expiresAt,"reason":"revoked"}""".toByteArray()
}

/** Runs against the real NATS from `pnpm infra:up` on localhost:4222, with a throwaway stream per test. */
class RevokedGrantFeedTest {
    private lateinit var nc: Connection
    private val tag = "t" + System.nanoTime().toString(36)
    private val spec = StreamSpec(tag.uppercase(), listOf("$tag.grant.>"), Duration.ofHours(1))
    private val subject = "$tag.grant.revoked.v1"
    private val feeds = mutableListOf<RevokedGrantFeed>()

    @BeforeEach
    fun connect() {
        nc = Bus.connect(NATS, "revoked-grant-feed-test")
        Bus.ensureStream(nc, spec.name, spec.subjects, spec.maxAge)
    }

    @AfterEach
    fun cleanup() {
        feeds.forEach { it.close() }
        runCatching { nc.jetStreamManagement().deleteStream(spec.name) }
        nc.close()
    }

    @Test
    fun `a restart replays revocations from the window and follows new ones`() {
        // test-quality: allow-clock a real NATS server's clock
        val now = Instant.now()
        publish("g-before", now.minusSeconds(30))
        // test-quality: allow-clock a real NATS server's clock
        val cache = RevokedGrantCache(Clock.systemUTC())
        val feed = feed(cache)
        waitFor { "g-before" in cache.ids() }
        // test-quality: allow-clock a real NATS server's clock
        publish("g-after", Instant.now())
        waitFor { "g-after" in cache.ids() }
        feed.subscribed shouldBe true
    }

    @Test
    fun `nothing before the replay window is read`() {
        // The window is judged by the NATS server against the feed's clock, so the feed gets a clock that stands between
        // the server's own timestamps of the two messages: no sleep, and the skew between this machine and the server
        // (measured 7 s between the WSL VM and the Windows host) cannot matter.
        // test-quality: allow-clock the payload time is only read by the cache, which runs on the real clock
        val old = serverTime(publish("g-old", Instant.now()))
        // test-quality: allow-clock see above
        val new = serverTime(publish("g-new", Instant.now()))
        check(new.isAfter(old)) { "the server stamped both messages alike" }
        val between = old.plus(Duration.between(old, new).dividedBy(2))
        // test-quality: allow-clock a clock fixed on the server's own timestamps
        val cache = RevokedGrantCache(Clock.systemUTC())
        feed(cache, Duration.ZERO, Clock.fixed(between, ZoneOffset.UTC))
        waitFor { "g-new" in cache.ids() }
        cache.ids() shouldContainExactly setOf("g-new")
    }

    @Test
    fun `a service clock minutes off the server's still replays the revocations that matter`() {
        // Replay (10 minutes by default) is longer than a delegated token lives (5 minutes), so a clock that is wrong
        // by up to 5 minutes either way misses nothing: ahead, the window starts later but still before the revocation.
        for (skew in listOf(Duration.ofMinutes(4), Duration.ofMinutes(-4))) {
            val id = "g-skew-${skew.toMinutes()}"
            // test-quality: allow-clock the cache runs on the real clock
            publish(id, Instant.now())
            // test-quality: allow-clock a real NATS server's clock, skewed on purpose
            val clock = Clock.offset(Clock.systemUTC(), skew)
            // test-quality: allow-clock a real NATS server's clock
            val cache = RevokedGrantCache(Clock.systemUTC())
            feed(cache, Duration.ofMinutes(10), clock)
            waitFor { id in cache.ids() }
        }
    }

    @Test
    fun `a revocation published while the connection is still being made is not lost`() {
        // test-quality: allow-clock a real NATS server's clock
        val cache = RevokedGrantCache(Clock.systemUTC())
        // The first reading of the clock (start) is the real time, every later one an hour on: a feed that counted its
        // window from the moment of subscribing would start an hour after the revocation and never see it.
        val readings =
            java.util.concurrent.atomic
                .AtomicInteger()
        val clock =
            object : Clock() {
                override fun getZone(): ZoneOffset = ZoneOffset.UTC

                override fun withZone(zone: java.time.ZoneId?): Clock = this

                override fun instant(): Instant =
                    // test-quality: allow-clock the real NATS server judges the window against its own clock
                    Instant.now().plus(
                        if (readings.getAndIncrement() ==
                            0
                        ) {
                            Duration.ZERO
                        } else {
                            Duration.ofHours(1)
                        },
                    )
            }
        RevokedGrantFeed(NATS, "test-$tag", cache, clock, RevokedGrantFeedSettings(spec, subject, Duration.ofMinutes(5)))
            .also { feeds += it }
            .start()
        // test-quality: allow-clock a real NATS server's clock
        publish("g-early", Instant.now())
        waitFor { "g-early" in cache.ids() }
    }

    @Test
    fun `a payload from a newer producer, with fields unknown here, is read like any other`() {
        // test-quality: allow-clock a real NATS server's clock
        val cache = RevokedGrantCache(Clock.systemUTC())
        val feed = feed(cache)
        waitFor { feed.subscribed }
        // test-quality: allow-clock a real NATS server's clock
        val now = Instant.now()
        val payload = """{"grantId":"g-newer","occurredAt":"$now","expiresAt":"${now.plus(Duration.ofDays(30))}","reason":"revoked"}"""
        nc.jetStream().publish(subject, FutureEvents.newer(GrantEvents.REVOKED, payload))
        waitFor { "g-newer" in cache.ids() }
    }

    private fun feed(
        cache: RevokedGrantCache,
        replay: Duration = Duration.ofMinutes(10),
        // test-quality: allow-clock the feed's replay window is judged against the real NATS server's clock
        clock: Clock = Clock.systemUTC(),
    ): RevokedGrantFeed =
        RevokedGrantFeed(NATS, "test-$tag", cache, clock, RevokedGrantFeedSettings(spec, subject, replay))
            .also { feeds += it }
            .start()

    private fun publish(
        grantId: String,
        occurredAt: Instant,
    ): Long {
        val expires = occurredAt.plus(Duration.ofDays(30))
        return nc
            .jetStream()
            .publish(
                subject,
                """{"grantId":"$grantId","occurredAt":"$occurredAt","expiresAt":"$expires","reason":"revoked"}""".toByteArray(),
            ).seqno
    }

    /** When the NATS server stored the message: its clock, not this machine's. */
    private fun serverTime(seq: Long): Instant =
        nc
            .jetStreamManagement()
            .getMessage(spec.name, seq)
            .time
            .toInstant()

    private fun waitFor(condition: () -> Boolean) {
        // Generous: the full parallel build runs many JVMs and test databases on the same machine.
        val deadline = System.nanoTime() + Duration.ofSeconds(30).toNanos()
        while (!condition()) {
            check(System.nanoTime() < deadline) { "condition not met in time" }
            // test-quality: allow-sleep polls a real NATS consumer
            Thread.sleep(50)
        }
    }

    private companion object {
        const val NATS = "nats://localhost:4222"
    }
}
