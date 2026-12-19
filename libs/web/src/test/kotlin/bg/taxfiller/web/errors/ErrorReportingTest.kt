package bg.taxfiller.web.errors

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test
import java.time.Clock

/** OP01c: an error report leaves the process scrubbed or not at all (the proof set of apps/bff/test/errorReporting.test.ts). */
class ErrorReportingTest {
    private val stub = StubStore()
    private val json = jacksonObjectMapper()

    @AfterEach
    fun stop() = stub.close()

    private fun sent(): Pair<Received, JsonNode> {
        val received = stub.next() ?: fail("nothing was sent")
        return received to json.readTree(received.body)
    }

    @Test
    fun `removes an EGN, e-mail, IBAN, token, names, Cyrillic text, UUIDs and long numbers from message, cause, tags and extras`() {
        val reporter = Reporters.forStub(stub, flagOn = true)
        val extra =
            mapOf(
                "note" to Synthetic.leakyMessage(),
                Synthetic.EMAIL to "key holds an address",
                "count" to 3,
                "nested" to mapOf("email" to Synthetic.EMAIL),
                "list" to listOf(Synthetic.EGN),
            )
        val context = ErrorContext(ErrorKind.REQUEST, "/v1/cases/{id}", "POST", "req-${Synthetic.EGN}", extra)
        reporter.report(Synthetic.leakyError(), context)

        val (received, event) = sent()
        for (value in Synthetic.PERSONAL) assertFalse(received.body.contains(value), "the report holds a personal value")
        val values = event["exception"]["values"]
        assertEquals(2, values.size(), "the cause first, then the thrown exception")
        assertEquals("java.io.IOException", values[0]["type"].asText())
        assertEquals("lookup of [id] for [email] in [text] [text] failed after [number] ms", values[0]["value"].asText())
        val thrown = values[1]["value"].asText()
        for (mask in listOf("[personal-number]", "[email]", "[iban]", "[token]", "[name]")) assertTrue(thrown.contains(mask), mask)
        assertEquals("req-[personal-number]", event["tags"]["request_id"].asText())
        assertEquals(3, event["extra"]["count"].asInt())
        assertTrue(event["extra"].has("[email]"), "a key is scrubbed like a value")
        assertFalse(event["extra"].has("nested"))
        assertFalse(event["extra"].has("list"))
    }

    @Test
    fun `sends only the allowed fields - no request, user, breadcrumbs, contexts, threads, server name or paths`() {
        val reporter = Reporters.forStub(stub, flagOn = true)
        reporter.report(IllegalArgumentException("x is undefined"), ErrorContext(ErrorKind.REQUEST, "/v1/home", "GET", "req-12ab"))

        val (received, event) = sent()
        val keys = event.fieldNames().asSequence().toSortedSet()
        val allowed =
            sortedSetOf(
                "environment",
                "event_id",
                "exception",
                "extra",
                "level",
                "logger",
                "platform",
                "release",
                "sdk",
                "tags",
                "timestamp",
            )
        assertEquals(allowed, keys)
        assertEquals(
            mapOf("service" to "test-service", "kind" to "request", "route" to "/v1/home", "method" to "GET", "request_id" to "req-12ab"),
            json.convertValue(event["tags"], Map::class.java),
        )
        assertEquals("test", event["environment"].asText())
        assertEquals("abc1234", event["release"].asText())
        assertEquals("java", event["platform"].asText())
        assertTrue(Regex("^[0-9a-f]{32}$").matches(event["event_id"].asText()))
        val exception = event["exception"]["values"][0]
        assertEquals("java.lang.IllegalArgumentException", exception["type"].asText())
        val frames = exception["stacktrace"]["frames"]
        assertTrue(frames.size() in 1..ErrorEventFactory.MAX_FRAMES)
        val frameKeys = setOf("module", "function", "filename", "lineno", "in_app")
        frames.forEach { frame -> assertTrue(frameKeys.containsAll(frame.fieldNames().asSequence().toSet())) }
        assertTrue(frames.any { it["in_app"].asBoolean() }, "this test's own frame counts as our code")
        assertEquals("/api/7/store/", received.path)
        val headers = received.headers.keys
        assertTrue(setOf("content-type", "x-sentry-auth", "user-agent", "host", "content-length").containsAll(headers), headers.toString())
        assertTrue(received.headers.getValue("x-sentry-auth").contains("sentry_key=publickey0001"))
    }

    @Test
    fun `masks with the shared patterns as the log pipeline does`() {
        val scrubber = Reporters.scrubber()
        assertEquals(
            "save failed for Testina Syntheva <[email]> (${Synthetic.CYRILLIC}), EGN [personal-number], IBAN [iban], Bearer [token]",
            scrubber.shared(Synthetic.leakyMessage()),
        )
        assertEquals("call [phone] or [phone]", scrubber.shared("call +359 88 123 4567 or 0888 123 456"))
        assertEquals("plain", scrubber.shared("plain"))
        assertEquals(
            "epoch 1234567890 stays (born before 1920 is left out)",
            scrubber.shared("epoch 1234567890 stays (born before 1920 is left out)"),
        )
        for (pattern in LogPatterns.fromClasspath()) {
            assertEquals(1, Regex(pattern.regex).toPattern().matcher("").groupCount(), "${pattern.kind}: one capture group")
        }
    }

    @Test
    fun `cuts text to 500 characters and keeps at most 20 scalar extras`() {
        val scrubber = Reporters.scrubber()
        assertEquals(ErrorScrubber.MAX_TEXT + 3, scrubber.text("a".repeat(2000)).length)
        val many = (1..40).associate { "k$it" to it }
        assertEquals(ErrorScrubber.MAX_EXTRA_KEYS, scrubber.extra(many).size)
        assertEquals(setOf("ok"), scrubber.extra(mapOf("nan" to Double.NaN, "ok" to 1.5, "obj" to Any())).keys)
    }

    @Test
    fun `drops the event when scrubbing fails or something still matches`() {
        val broken = ErrorScrubber(listOf(RedactionPattern("bad", "(unclosed", "[x]")), json)
        assertNull(broken.event(Reporters.eventWith("anything")))
        // a pattern the scrubber cannot remove (its replacement matches it again) must not be sent
        val stubborn = ErrorScrubber(listOf(RedactionPattern("loop", "(secret)", "secret")), json)
        assertNull(stubborn.event(Reporters.eventWith("a secret")))
        assertNotNull(Reporters.scrubber().event(Reporters.eventWith("plain")))
    }

    @Test
    fun `keeps class, method, file name and line of the innermost 30 frames, never a path or a free-text name`() {
        val inner = StackTraceElement("bg.taxfiller.x.SaveService", "save", "SaveService.kt", 10)
        val spaced = StackTraceElement("bg.taxfiller.x.SaveTest", "save fails for ${Synthetic.NAME}", "SaveTest.kt", 11)
        val cyrillic = StackTraceElement("bg.taxfiller.x.Save", "Тест", "C:\\Users\\someone\\Save.kt", 12)
        val outer = (1..40).map { StackTraceElement("org.springframework.web.Handler", "handle", "Handler.java", it) }
        val frames = ErrorEventFactory.frames((listOf(inner, spaced, cyrillic) + outer).toTypedArray())
        assertEquals(ErrorEventFactory.MAX_FRAMES, frames.size)
        assertEquals(ErrorFrame("bg.taxfiller.x.SaveService", "save", "SaveService.kt", 10, true), frames.last(), "oldest first")
        assertEquals("?", frames[frames.size - 2].function)
        assertEquals("?", frames[frames.size - 3].function)
        assertNull(frames[frames.size - 3].filename)
        assertFalse(frames.first().inApp)
        assertFalse(json.writeValueAsString(frames).contains("Syntheva"))
    }

    @Test
    fun `reads at most five causes and stops at a cycle`() {
        val first = IllegalStateException("first")
        val second = IllegalStateException("second", first)
        first.initCause(second)
        assertEquals(listOf(first, second), ErrorEventFactory.chain(second))
        val deep = (1..10).fold(RuntimeException("root") as Throwable) { cause, i -> RuntimeException("level $i", cause) }
        assertEquals(ErrorEventFactory.MAX_CHAIN, ErrorEventFactory.chain(deep).size)
        val event = ErrorEventFactory(Reporters.SETTINGS, Clock.systemUTC()).build(second, ErrorContext(ErrorKind.JOB))
        assertEquals(mapOf("service" to "test-service", "kind" to "job"), event.tags)
    }
}
