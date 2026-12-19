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
        // test-quality: allow-clock a real NATS server's clock
        publish("g-old", Instant.now())
        // The window is judged by the NATS server's clock against this JVM's, and in the WSL VM the two differ by up to
        // a second in either direction (measured +-0.7 s, changing from minute to minute): the margins (2.5 s each
        // way) absorb that. The old 0.5 s window and 1.5 s sleep did not, which is why the test failed now and then.
        // test-quality: allow-sleep the replay window is judged against the real NATS server's clock
        Thread.sleep(5000)
        // test-quality: allow-clock a real NATS server's clock
        val cache = RevokedGrantCache(Clock.systemUTC())
        // No waiting for the subscription: the window counts from start(), so a slow connect cannot lose g-new.
        feed(cache, Duration.ofMillis(2500))
        // test-quality: allow-clock a real NATS server's clock
        publish("g-new", Instant.now())
        waitFor { "g-new" in cache.ids() }
        cache.ids() shouldContainExactly setOf("g-new")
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
        RevokedGrantFeed(NATS, "test-$tag", cache, clock, RevokedGrantFeedSettings(spec, subject, Duration.ofSeconds(5)))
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
    ): RevokedGrantFeed =
        // test-quality: allow-clock the feed's replay window is judged against the real NATS server's clock
        RevokedGrantFeed(NATS, "test-$tag", cache, Clock.systemUTC(), RevokedGrantFeedSettings(spec, subject, replay))
            .also { feeds += it }
            .start()

    private fun publish(
        grantId: String,
        occurredAt: Instant,
    ) {
        val expires = occurredAt.plus(Duration.ofDays(30))
        nc.jetStream().publish(
            subject,
            """{"grantId":"$grantId","occurredAt":"$occurredAt","expiresAt":"$expires","reason":"revoked"}""".toByteArray(),
        )
    }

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
