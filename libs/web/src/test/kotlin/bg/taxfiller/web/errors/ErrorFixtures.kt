package bg.taxfiller.web.errors

import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import java.time.Clock
import java.time.Duration

/**
 * Obviously synthetic values shaped to match the log redaction patterns (deploy/platform/monitoring/log-patterns.json),
 * the same as the BFF's test (apps/bff/test/errorReporting.test.ts).
 */
object Synthetic {
    const val EGN = "7501010010"
    const val EMAIL = "test.person@example.invalid"
    const val IBAN = "BG00TEST00000000000000"
    const val TOKEN = "eyJhbGciOiJub25lIn0.eyJzdWIiOiJzeW50aGV0aWMifQ.c3ludGhldGlj"
    const val NAME = "Testina Syntheva"
    const val CYRILLIC = "Тестина Синтетична"
    const val PLACE = "град Синтетично"
    const val UUID = "8d6f2c1e-4b7a-4c39-9a51-3f0e2d7b6a10"
    const val LONG_NUMBER = "12345678"

    val PERSONAL =
        listOf(
            EGN,
            EMAIL,
            IBAN,
            TOKEN,
            NAME,
            "Testina",
            "Syntheva",
            CYRILLIC,
            "Тестина",
            "Синтетично",
            "град",
            UUID,
            LONG_NUMBER,
        )

    fun leakyMessage(): String = "save failed for $NAME <$EMAIL> ($CYRILLIC), EGN $EGN, IBAN $IBAN, Bearer $TOKEN"

    /** An exception whose message and cause carry every kind of personal value. */
    fun leakyError(): Throwable =
        IllegalStateException(
            leakyMessage(),
            java.io.IOException("lookup of $UUID for $EMAIL in $PLACE failed after $LONG_NUMBER ms"),
        )
}

object Reporters {
    val SETTINGS = ReporterSettings(service = "test-service", environment = "test", release = "abc1234")

    fun scrubber(): ErrorScrubber = ErrorScrubber(LogPatterns.fromClasspath(), jacksonObjectMapper())

    fun parts(
        sender: ErrorEventSender,
        drops: MutableList<String> = mutableListOf(),
    ): ReporterParts = ReporterParts(ErrorEventFactory(SETTINGS, Clock.systemUTC()), scrubber(), sender, DropListener { drops.add(it) })

    fun sender(
        stub: StubStore,
        timeout: Duration = Duration.ofSeconds(2),
    ): HttpStoreSender = HttpStoreSender(Dsn.parse(stub.dsn())!!, timeout)

    fun forStub(
        stub: StubStore,
        flagOn: Boolean,
        maxPerMinute: Int = 30,
        drops: MutableList<String> = mutableListOf(),
    ): ScrubbingErrorReporter =
        ScrubbingErrorReporter(
            parts(sender(stub), drops),
            ErrorReportingSwitch { flagOn },
            ReportRateLimit(maxPerMinute),
            ScrubbingErrorReporter.boundedExecutor(),
        )

    fun eventWith(value: String): ErrorEvent =
        ErrorEvent(
            eventId = "0".repeat(32),
            timestamp = 1.0,
            platform = "java",
            level = "error",
            logger = "test-service",
            environment = "test",
            release = "r",
            tags = emptyMap(),
            exception = ExceptionValues(listOf(ErrorException("java.lang.Exception", value))),
            extra = emptyMap(),
            sdk = Sdk("taxfiller.kotlin", "1"),
        )
}
