package bg.taxfiller.web

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.mock.env.MockEnvironment
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get

@SpringBootTest(
    classes = [TestApp::class],
    properties = [
        "taxfiller.security.public-paths=/open/**",
        "spring.application.name=test-service",
        "TAXFILLER_VERSION=1.4.0",
        "TAXFILLER_COMMIT=abc1234",
        "TAXFILLER_BUILT_AT=2026-12-01T10:00:00Z",
    ],
)
@AutoConfigureMockMvc
@Import(TokenConfig::class)
class VersionTest {
    @Autowired lateinit var mvc: MockMvc

    @Test
    fun `version is public even when public-paths does not list it`() {
        mvc.get("/version").andExpect {
            status { isOk() }
            jsonPath("$.service") { value("test-service") }
            jsonPath("$.version") { value("1.4.0") }
            jsonPath("$.commit") { value("abc1234") }
            jsonPath("$.builtAt") { value("2026-12-01T10:00:00Z") }
        }
    }

    @Test
    fun `other paths still need a token`() {
        mvc.get("/me").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `defaults apply when nothing is set`() {
        val info = EnvironmentVersionInfoSource(MockEnvironment().withProperty("spring.application.name", "x")).current()
        assertEquals(VersionInfo("x", "dev", "unknown", "unknown"), info)
    }
}
