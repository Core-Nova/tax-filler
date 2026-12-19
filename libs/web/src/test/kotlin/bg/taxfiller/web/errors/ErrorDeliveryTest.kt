package bg.taxfiller.web.errors

import bg.taxfiller.flags.client.SnapshotSource
import bg.taxfiller.flags.model.FlagRule
import bg.taxfiller.flags.model.FlagSnapshot
import bg.taxfiller.flags.model.FlagState
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.store.FlagSnapshotStore
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.autoconfigure.AutoConfigurations
import org.springframework.boot.task.ThreadPoolTaskSchedulerCustomizer
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import java.time.Duration
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** OP01c: nothing is sent unless a DSN is set and the flag is on; a slow or failing GlitchTip never reaches the caller. */
class ErrorDeliveryTest {
    private val stub = StubStore()

    @AfterEach
    fun stop() = stub.close()

    private val contexts =
        ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(FlagSwitchAutoConfiguration::class.java, ErrorReportingAutoConfiguration::class.java))
            .withPropertyValues("spring.application.name=test-service")

    @Test
    fun `builds no reporter, no thread and no scheduler hook without a DSN or with a malformed one`() {
        for (dsn in listOf("", "   ", "not a url", "https://glitchtip.svc/7", "ftp://k@host/7", "https://k@host/abc")) {
            contexts.withPropertyValues("taxfiller.error-tracking.dsn=$dsn").run { context ->
                assertSame(NoErrorReporter, context.getBean(ErrorReporter::class.java), dsn)
            }
        }
        contexts.run { context ->
            assertSame(NoErrorReporter, context.getBean(ErrorReporter::class.java))
            assertTrue(context.getBeansOfType(ThreadPoolTaskSchedulerCustomizer::class.java).isEmpty())
        }
    }

    @Test
    fun `builds the scrubbing reporter and the scheduler hook with a DSN`() {
        contexts.withPropertyValues("taxfiller.error-tracking.dsn=${stub.dsn()}").run { context ->
            assertTrue(context.getBean(ErrorReporter::class.java) is ScrubbingErrorReporter)
            assertEquals(1, context.getBeansOfType(ThreadPoolTaskSchedulerCustomizer::class.java).size)
        }
    }

    @Test
    fun `reads ops error_reporting through the flag client at every report`() {
        val registry = FlagRegistry.fromClasspath()
        var on = false
        val source =
            SnapshotSource {
                FlagSnapshot(
                    "test",
                    1,
                    registry.definitions.map {
                        FlagState(
                            it,
                            if (on &&
                                it.key == ErrorReportingSwitch.FLAG
                            ) {
                                FlagRule(everyone = true)
                            } else {
                                null
                            },
                        )
                    },
                )
            }
        val store = FlagSnapshotStore(registry, source, "test")
        val switch = FlagErrorReportingSwitch(providerOf(store))
        assertFalse(switch.enabled(), "the registry default is off")
        on = true
        store.refresh()
        assertTrue(switch.enabled())
        assertFalse(FlagErrorReportingSwitch(providerOf(null)).enabled(), "no flag client: off")
    }

    @Test
    fun `sends nothing while the flag is off`() {
        Reporters.forStub(stub, flagOn = false).report(Synthetic.leakyError(), ErrorContext(ErrorKind.JOB))
        assertNull(stub.next(1))
    }

    @Test
    fun `caps the reports per minute`() {
        val drops: MutableList<String> = CopyOnWriteArrayList()
        val reporter = Reporters.forStub(stub, flagOn = true, maxPerMinute = 2, drops = drops)
        repeat(4) { reporter.report(IllegalStateException("boom"), ErrorContext(ErrorKind.JOB)) }
        assertNotNull(stub.next())
        assertNotNull(stub.next())
        assertNull(stub.next(1))
        assertEquals(listOf("rate", "rate"), drops)
        var now = 0L
        val limit = ReportRateLimit(1) { now }
        assertTrue(limit.tryAcquire())
        assertFalse(limit.tryAcquire())
        now = 60_000L
        assertTrue(limit.tryAcquire(), "a new minute")
    }

    @Test
    fun `parses DSNs with a path prefix and a port`() {
        val dsn = Dsn.parse("http://k1@errors.local:8000/sub/42")
        assertEquals(Dsn("http://errors.local:8000/sub", "k1", "42"), dsn)
        assertEquals("http://errors.local:8000/sub/api/42/store/", dsn!!.storeUrl)
    }

    @Test
    fun `a timeout, a refused connection or a non-2xx answer drops the report`() {
        stub.delayMillis = 3_000
        val started = System.nanoTime()
        assertFalse(Reporters.sender(stub, Duration.ofMillis(200)).send("{}"))
        assertTrue(Duration.ofNanos(System.nanoTime() - started) < Duration.ofSeconds(2), "the timeout holds")
        stub.delayMillis = 0
        stub.status = 403
        assertFalse(Reporters.sender(stub).send("{}"))
        stub.status = 200
        assertTrue(Reporters.sender(stub).send("{}"))
        val closed = StubStore()
        val sender = Reporters.sender(closed)
        closed.close()
        assertFalse(sender.send("{}"))
    }

    @Test
    fun `report never throws or waits - a broken switch, a failing sender, a full queue`() {
        val drops: MutableList<String> = CopyOnWriteArrayList()
        ScrubbingErrorReporter(
            Reporters.parts({ true }, drops),
            { throw IllegalStateException("flag client broke") },
            ReportRateLimit(10),
            ScrubbingErrorReporter.boundedExecutor(),
        ).report(Synthetic.leakyError(), ErrorContext(ErrorKind.JOB))
        assertEquals(listOf("error"), drops)

        val gate = CountDownLatch(1)
        val blocked: MutableList<String> = CopyOnWriteArrayList()
        val blocking = ErrorEventSender { gate.await(5, TimeUnit.SECONDS) }
        val reporter =
            ScrubbingErrorReporter(
                Reporters.parts(blocking, blocked),
                { true },
                ReportRateLimit(10),
                ScrubbingErrorReporter.boundedExecutor(1),
            )
        val started = System.nanoTime()
        repeat(4) { reporter.report(IllegalStateException("boom"), ErrorContext(ErrorKind.JOB)) }
        assertTrue(Duration.ofNanos(System.nanoTime() - started) < Duration.ofSeconds(1), "the caller never waits")
        gate.countDown()
        reporter.close()
        assertTrue(blocked.count { it == "queue" } >= 2, blocked.toString())
    }

    @Test
    fun `logs only the reason of a drop, never the content`() {
        val dropped = CountDownLatch(1)
        val drops: MutableList<String> =
            object : CopyOnWriteArrayList<String>() {
                override fun add(element: String): Boolean = super.add(element).also { dropped.countDown() }
            }
        val reporter =
            ScrubbingErrorReporter(
                Reporters.parts({ false }, drops),
                { true },
                ReportRateLimit(10),
                ScrubbingErrorReporter.boundedExecutor(),
            )
        reporter.report(Synthetic.leakyError(), ErrorContext(ErrorKind.JOB))
        assertTrue(dropped.await(5, TimeUnit.SECONDS), "the drop is reported")
        reporter.close()
        assertEquals(listOf("send"), drops)
    }

    private fun providerOf(store: FlagSnapshotStore?): ObjectProvider<FlagSnapshotStore> =
        object : ObjectProvider<FlagSnapshotStore> {
            override fun getObject(vararg args: Any?): FlagSnapshotStore = store ?: throw IllegalStateException("none")

            override fun getIfAvailable(): FlagSnapshotStore? = store

            override fun getIfUnique(): FlagSnapshotStore? = store

            override fun getObject(): FlagSnapshotStore = store ?: throw IllegalStateException("none")
        }
}
