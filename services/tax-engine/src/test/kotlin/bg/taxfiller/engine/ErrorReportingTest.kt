package bg.taxfiller.engine

import bg.taxfiller.security.TestTokens
import bg.taxfiller.web.versioning.Unversioned
import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController
import java.net.InetSocketAddress
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/** A local stand-in for GlitchTip's store endpoint (never a real one): records each body. */
class StoreStub : AutoCloseable {
    val bodies = LinkedBlockingQueue<String>()
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)

    init {
        server.createContext("/") { exchange ->
            bodies.add(String(exchange.requestBody.readAllBytes(), Charsets.UTF_8))
            exchange.sendResponseHeaders(200, -1)
            exchange.close()
        }
        server.start()
    }

    val dsn: String get() = "http://publickey0001@127.0.0.1:${server.address.port}/7"

    fun next(seconds: Long): String? = bodies.poll(seconds, TimeUnit.SECONDS)

    override fun close() = server.stop(0)
}

/** The request of both tests: the standard 500 problem, whatever the reporter does. */
fun MockMvc.boom(tokens: TestTokens) =
    // test-quality: synthetic made-up EGN-shaped digits (1975-01-01) to prove the path value is scrubbed
    get("/test-errors/boom/7501010010") { header("Authorization", "Bearer ${tokens.user("user-1")}") }.andExpect {
        status { isInternalServerError() }
        jsonPath("$.code") { value("internal_error") }
    }

/** OP01c: with a DSN and `ops.error_reporting` on, libs/web reports an unexpected 500 of tax-engine once, scrubbed. */
@SpringBootTest(properties = ["taxfiller.engine.registry.flags.enabled=ops.error_reporting"])
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class, ErrorReportingTest.FailingEndpoint::class)
class ErrorReportingTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `an endpoint that throws answers the standard 500 problem and one scrubbed event reaches the stub`() {
        mvc.boom(tokens)
        val body = STUB.next(5) ?: error("nothing was sent")
        // test-quality: synthetic the same made-up EGN-shaped digits as in the request
        for (value in listOf("7501010010", "Testina", "Syntheva", "test.person@example.invalid")) assertFalse(body.contains(value))
        assertEquals(true, body.contains("\"route\":\"/test-errors/boom/{id}\""))
        assertEquals(true, body.contains("\"service\":\"tax-engine\""))
        assertNull(STUB.next(1), "one event")
    }

    /**
     * An endpoint forced to throw, with synthetic personal values in the message. Nested in a test class, so the
     * component scan of the other tests leaves it out; these tests import it.
     */
    @RestController
    @Unversioned
    class FailingEndpoint {
        @GetMapping("/test-errors/boom/{id}")
        fun boom(
            @PathVariable id: String,
        ): Nothing {
            // test-quality: synthetic made-up name, EGN-shaped digits and a reserved .invalid address, all to be scrubbed
            throw IllegalStateException("total failed for Testina Syntheva, EGN 7501010010, test.person@example.invalid")
        }
    }

    companion object {
        private val STUB = StoreStub()

        @JvmStatic
        @DynamicPropertySource
        fun dsn(registry: DynamicPropertyRegistry) = registry.add("taxfiller.error-tracking.dsn") { STUB.dsn }

        @JvmStatic
        @AfterAll
        fun stop() = STUB.close()
    }
}

/** OP01c: the same with the flag at its registry default (off): the 500 problem, nothing sent. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class, ErrorReportingTest.FailingEndpoint::class)
class ErrorReportingFlagOffTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `nothing is sent while ops error_reporting is off`() {
        mvc.boom(tokens)
        assertNull(STUB.next(2))
    }

    companion object {
        private val STUB = StoreStub()

        @JvmStatic
        @DynamicPropertySource
        fun dsn(registry: DynamicPropertyRegistry) = registry.add("taxfiller.error-tracking.dsn") { STUB.dsn }

        @JvmStatic
        @AfterAll
        fun stop() = STUB.close()
    }
}
