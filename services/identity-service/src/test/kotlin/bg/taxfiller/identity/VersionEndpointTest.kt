package bg.taxfiller.identity

import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.get

/** PV22: identity has its own Spring Security chain, so `/version` is permitted there as well as in libs/web. */
class VersionEndpointTest : IdentityTestBase() {
    @Test
    fun `version answers without a token`() {
        mvc.get("/version").andExpect {
            status { isOk() }
            jsonPath("$.service") { value("identity-service") }
            jsonPath("$.version") { isNotEmpty() }
        }
    }
}
