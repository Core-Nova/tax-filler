package bg.taxfiller.submission

import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.messaging.RevokedGrantCache
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TestTokens
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.post
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** PV11: a grant revoked after its delegated token was issued no longer prepares (`grant_expired`), at once. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(SubmissionTestBeans::class)
class RevokedGrantTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { SubmissionTestDatabase.url }
            registry.add("spring.flyway.default-schema") { SubmissionTestDatabase.schema }
        }
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var filing: FakeFilingClient

    @Autowired lateinit var revoked: RevokedGrantCache

    @BeforeEach
    fun reset() = filing.reset()

    @Test
    fun `a revoked grant is refused with grant_expired while its token is still valid`() {
        val client = UUID.randomUUID().toString()
        val caseId = filing.add(client)
        val grant = "g-" + UUID.randomUUID()
        val auth =
            "Bearer ${tokens.delegatedUnder(grant, client, UUID.randomUUID().toString(), setOf(Scopes.FILING_PREPARE, Scopes.CASE_READ))}"
        // test-quality: allow-clock a revoked grant stays revoked until expiry, judged by the real clock
        revoked.record(grant, Instant.now(), Instant.now().plus(Duration.ofDays(30)))

        mvc
            .post("/v1/preparations") {
                header("Authorization", auth)
                contentType = MediaType.APPLICATION_JSON
                content = """{"caseId":"$caseId","caseVersion":3}"""
            }.andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("grant_expired") }
            }
    }

    @Test
    fun `PV15b a revocation of a newer schema version with unknown fields refuses the grant like any other`() {
        val client = UUID.randomUUID().toString()
        val caseId = filing.add(client)
        val grant = "g-" + UUID.randomUUID()
        val auth =
            "Bearer ${tokens.delegatedUnder(grant, client, UUID.randomUUID().toString(), setOf(Scopes.FILING_PREPARE, Scopes.CASE_READ))}"
        val now = Instant.now() // test-quality: allow-clock a revoked grant stays revoked until expiry, judged by the real clock
        // what RevokedGrantFeed hands the cache for each message
        val payload = """{"grantId":"$grant","occurredAt":"$now","expiresAt":"${now.plus(Duration.ofDays(30))}","reason":"revoked"}"""
        revoked.recordEvent(FutureEvents.newer("identity.grant.revoked.v1", payload)) shouldBe true

        mvc
            .post("/v1/preparations") {
                header("Authorization", auth)
                contentType = MediaType.APPLICATION_JSON
                content = """{"caseId":"$caseId","caseVersion":3}"""
            }.andExpect {
                status { isForbidden() }
                jsonPath("$.code") { value("grant_expired") }
            }
    }
}
