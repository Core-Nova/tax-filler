package bg.taxfiller.web.errors

import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ProblemHandler
import bg.taxfiller.web.TestApp
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import jakarta.servlet.http.HttpServletRequest
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.http.HttpStatus
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.client.ResourceAccessException
import org.springframework.web.server.ResponseStatusException
import java.util.concurrent.atomic.AtomicBoolean

@RestController
class FailingController {
    @GetMapping("/open/errors/boom/{id}")
    fun boom(
        @PathVariable id: String,
    ): Nothing = throw Synthetic.leakyError()

    @GetMapping("/open/errors/refused")
    fun refused(): Nothing = throw ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY)

    @GetMapping("/open/errors/conflict")
    fun conflict(): Nothing = throw ConflictException("case_locked")

    @GetMapping("/open/errors/count")
    fun count(
        @RequestParam n: Int,
    ) = mapOf("n" to n)

    @GetMapping("/open/errors/upstream")
    fun upstream(): Nothing = throw ResourceAccessException("upstream did not answer")
}

/** The flag `ops.error_reporting` as a switch the test turns. */
@TestConfiguration
class FlagSwitchConfig {
    @Bean
    fun errorReportingSwitch(): ErrorReportingSwitch = ErrorReportingSwitch { ErrorReportingEndpointTest.FLAG.get() }
}

/** OP01c: the shared problem handler reports an unexpected 500 once, scrubbed, and nothing else; the answer never changes. */
@SpringBootTest(
    classes = [TestApp::class],
    properties = ["taxfiller.security.public-paths=/open/**", "taxfiller.web.api-prefix=", "spring.application.name=test-service"],
)
@AutoConfigureMockMvc
@Import(FlagSwitchConfig::class)
class ErrorReportingEndpointTest {
    @Autowired lateinit var mvc: MockMvc

    @BeforeEach
    fun reset() {
        FLAG.set(true)
        STUB.delayMillis = 0
        STUB.status = 200
        STUB.received.clear()
    }

    private fun internalError(url: String) =
        mvc.get(url).andExpect {
            status { isInternalServerError() }
            jsonPath("$.code") { value("internal_error") }
        }

    @Test
    fun `an unexpected error is the standard 500 problem and one scrubbed event with the route template, never the URL`() {
        internalError("/open/errors/boom/${Synthetic.EGN}?email=${Synthetic.EMAIL}")
        val received = STUB.next() ?: error("nothing was sent")
        for (value in Synthetic.PERSONAL) assertFalse(received.body.contains(value), "the report holds a personal value")
        val tags = jacksonObjectMapper().readTree(received.body)["tags"]
        assertEquals("/open/errors/boom/{id}", tags["route"].asText())
        assertEquals("GET", tags["method"].asText())
        assertEquals("test-service", tags["service"].asText())
        assertNull(STUB.next(1), "one event")
    }

    @Test
    fun `nothing is reported while the flag is off`() {
        FLAG.set(false)
        internalError("/open/errors/boom/1")
        assertNull(STUB.next(1))
    }

    @Test
    fun `4xx problems, Spring's refusals, an unknown path and an upstream failure are not reported`() {
        mvc.get("/open/errors/conflict").andExpect { status { isConflict() } }
        // Spring's own 4xx exceptions reach the catch-all (500 today) but are not reported
        internalError("/open/errors/refused")
        mvc.get("/open/errors/nowhere").andExpect { status { isNotFound() } }
        // the shared handler answers a type mismatch with its catch-all 500 (services map it to 400 themselves)
        internalError("/open/errors/count?n=x")
        internalError("/open/errors/upstream")
        assertNull(STUB.next(1))
    }

    @Test
    fun `the answer is the same when GlitchTip is slow, failing or the reporter throws`() {
        STUB.delayMillis = 3_000
        internalError("/open/errors/boom/1")
        STUB.delayMillis = 0
        STUB.status = 500
        internalError("/open/errors/boom/2")
        // both reports still reach the stub (the second after the first timed out); drained so no other test sees them
        STUB.next() ?: error("the slow report was not sent")
        STUB.next() ?: error("the failing report was not sent")
        val throwing = ProblemHandler(ErrorReporter { _, _ -> throw IllegalStateException("reporter broke") })
        val request: HttpServletRequest = MockHttpServletRequest("GET", "/x")
        assertEquals(500, throwing.handleUnexpected(IllegalStateException("boom"), request).statusCode.value())
    }

    companion object {
        val FLAG = AtomicBoolean(true)
        val STUB = StubStore()

        @JvmStatic
        @DynamicPropertySource
        fun dsn(registry: DynamicPropertyRegistry) {
            registry.add("taxfiller.error-tracking.dsn") { STUB.dsn() }
        }

        @JvmStatic
        @AfterAll
        fun stop() = STUB.close()
    }
}
