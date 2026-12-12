package bg.taxfiller.identity

import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.get

/** A signed-in caller of an address that does not exist is told so; it is not an error of this service. */
class UnknownPathTest : IdentityTestBase() {
    @Test
    fun `an unknown path is 404 not_found`() {
        val token = bffTokens(createUser().second)["access_token"].asText()
        listOf("/v1/nothing-here", "/nothing-here").forEach { path ->
            mvc.get(path) { header("Authorization", "Bearer $token") }.andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("not_found") }
            }
        }
    }
}
