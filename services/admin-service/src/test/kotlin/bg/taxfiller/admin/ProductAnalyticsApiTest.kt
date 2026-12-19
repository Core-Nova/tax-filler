package bg.taxfiller.admin

import bg.taxfiller.admin.service.AnalyticsFlags
import bg.taxfiller.security.Role
import bg.taxfiller.security.TestTokens
import io.kotest.matchers.shouldBe
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.hasSize
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get

/** The summary without Umami configured: the counters as before and `analytics.status` off (OP03, the default). */
@SpringBootTest(properties = ["taxfiller.admin.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class)
class ProductAnalyticsOffApiTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `not configured and flag off by default, the summary keeps its counters and says off`() {
        val token = tokens.user("analyst-off", setOf(Role.ANALYST))
        mvc.get("/v1/usage/summary") { header("Authorization", "Bearer $token") }.andExpect {
            status { isOk() }
            jsonPath("$.periods.today.signups") { exists() }
            jsonPath("$.analytics.status") { value("off") }
            jsonPath("$.analytics.periods") { isEmpty() }
        }
    }
}

/** The flag forced on for the test context; the real flag stays off by default in the registry. */
@TestConfiguration
class AnalyticsOnBeans {
    @Bean
    @Primary
    fun analyticsOn(): AnalyticsFlags = AnalyticsFlags { true }
}

/** Configured against canned Umami answers with the flag on: ANALYST sees aggregates only; other roles are refused. */
@SpringBootTest(properties = ["taxfiller.admin.nats.enabled=false"])
@AutoConfigureMockMvc
@Import(TestBeans::class, AnalyticsOnBeans::class)
class ProductAnalyticsApiTest {
    companion object {
        private val umami = FakeUmami()

        @JvmStatic
        @DynamicPropertySource
        fun properties(registry: DynamicPropertyRegistry) {
            databaseProperties(registry)
            registry.add("taxfiller.admin.analytics.url") { umami.url }
            registry.add("taxfiller.admin.analytics.website-id") { "0b7c3e4e-1f2a-4c5d-9e8f-123456789abc" }
            registry.add("taxfiller.admin.analytics.username") { "reader" }
            registry.add("taxfiller.admin.analytics.password") { "not-a-real-password" }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Test
    fun `ANALYST gets page views, visitors and route templates per period, and no person`() {
        val token = tokens.user("analyst-on", setOf(Role.ANALYST))
        mvc.get("/v1/usage/summary") { header("Authorization", "Bearer $token") }.andExpect {
            status { isOk() }
            jsonPath("$.analytics.status") { value("available") }
            jsonPath("$.analytics.periods.today.pageviews") { value(120) }
            jsonPath("$.analytics.periods.30d.visitors") { value(40) }
            jsonPath("$.analytics.periods.7d.topRoutes", hasSize<Any>(3))
            jsonPath("$.analytics.periods.7d.topRoutes[1].route") { value("/cases/[id]") }
            content { string(not(containsString("userId"))) }
            content { string(not(containsString("analyst-on"))) }
            content { string(not(containsString("token-1"))) }
        }
    }

    @Test
    fun `a role without usage read is refused before Umami is asked`() {
        val before = umami.requests.size
        val token = tokens.user("taxpayer", setOf(Role.TAX_USER))
        mvc.get("/v1/usage/summary") { header("Authorization", "Bearer $token") }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("staff_role_required") }
            content { string(not(containsString("analytics"))) }
        }
        umami.requests.size shouldBe before
    }
}
