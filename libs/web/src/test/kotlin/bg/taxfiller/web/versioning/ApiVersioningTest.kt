package bg.taxfiller.web.versioning

import bg.taxfiller.web.TestApp
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.time.LocalDate

@RestController
class VersionedProbeController {
    @GetMapping("/probe/versioned")
    fun versioned() = mapOf("ok" to true)

    @GetMapping("/probe/old")
    @DeprecatedEndpoint(since = "2026-12-01", sunset = "2027-06-30", successor = "/v2/probe/old")
    fun old() = mapOf("ok" to true)
}

@Unversioned
@RestController
class UnversionedProbeController {
    @GetMapping("/probe/unversioned")
    fun unversioned() = mapOf("ok" to true)
}

@SpringBootTest(classes = [TestApp::class])
@AutoConfigureMockMvc
class ApiVersioningTest {
    @Autowired lateinit var mvc: MockMvc

    @Test
    fun `a controller is served under v1 and not under its bare path`() {
        mvc.get("/v1/probe/versioned").andExpect { status { isOk() } }
        mvc.get("/probe/versioned").andExpect { status { isNotFound() } }
    }

    @Test
    fun `an unversioned controller keeps its bare path`() {
        mvc.get("/probe/unversioned").andExpect { status { isOk() } }
        mvc.get("/v1/probe/unversioned").andExpect { status { isNotFound() } }
    }

    @Test
    fun `a deprecated endpoint answers with Deprecation, Sunset and Link headers`() {
        mvc.get("/v1/probe/old").andExpect {
            status { isOk() }
            header { string("Deprecation", "@1796083200") }
            header { string("Sunset", "Wed, 30 Jun 2027 23:59:59 GMT") }
            header { string("Link", "</v2/probe/old>; rel=\"successor-version\"") }
        }
        mvc.get("/v1/probe/versioned").andExpect {
            header { doesNotExist("Deprecation") }
            header { doesNotExist("Sunset") }
        }
    }
}

class DeprecationHeadersTest {
    @Test
    fun `the headers without a successor carry no link`() {
        val headers = DeprecationHeaders.of(LocalDate.parse("2026-12-01"), LocalDate.parse("2027-06-30"))
        assertEquals(setOf("Deprecation", "Sunset"), headers.keys)
    }

    @Test
    fun `a sunset before the deprecation is refused`() {
        assertThrows(IllegalArgumentException::class.java) {
            DeprecationHeaders.of(LocalDate.parse("2027-01-02"), LocalDate.parse("2027-01-01"))
        }
    }

    @Test
    fun `the sunset day itself is not past the sunset`() {
        val sunset = LocalDate.parse("2027-06-30")
        assertFalse(DeprecationHeaders.isPastSunset(sunset, Instant.parse("2027-06-30T23:59:59Z")))
        assertTrue(DeprecationHeaders.isPastSunset(sunset, Instant.parse("2027-07-01T00:00:00Z")))
    }
}
