package bg.taxfiller.filing

import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.security.Role
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.TestTokens
import com.nimbusds.jwt.JWTClaimsSet
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import java.time.Instant
import java.util.Date
import java.util.UUID

/**
 * PV13b: a break-glass token (SUPPORT, claim `bg`) lists and reads the cases of the user it was opened for, and none
 * of its reads writes anything: no obsolete marks, no pack version, no stored computation, no version change.
 */
@SpringBootTest(properties = ["taxfiller.filing.consumer-enabled=false"])
@AutoConfigureMockMvc
@Import(FilingTestBeans::class)
class BreakGlassReadTest : CaseApiTestBase() {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) {
            registry.add("spring.datasource.url") { FilingTestDatabase.url }
            registry.add("spring.flyway.default-schema") { FilingTestDatabase.schema }
        }
    }

    /** The token identity issues on open: the support member's `sub`, role SUPPORT, admin client, `bg` naming [target]. */
    private fun breakGlass(target: String): String {
        val claims =
            JWTClaimsSet
                .Builder()
                .subject(UUID.randomUUID().toString())
                .issuer(tokens.issuer)
                .audience(tokens.audience)
                // test-quality: allow-clock token is validated against the real time by the resource server
                .issueTime(Date.from(Instant.now().minusSeconds(1)))
                // test-quality: allow-clock token is validated against the real time by the resource server
                .expirationTime(Date.from(Instant.now().plusSeconds(1800)))
                .claim("roles", listOf(Role.SUPPORT.name))
                .claim("scope", emptyList<String>())
                .claim("amr", listOf("pwd", "otp", "mfa"))
                .claim("azp", TestTokens.ADMIN_CLIENT)
                .claim("bg", mapOf("id" to UUID.randomUUID().toString(), "ticket" to "T-1", "sub" to target))
                .build()
        return "Bearer ${tokens.sign(claims)}"
    }

    private fun staff() = "Bearer ${tokens.user(UUID.randomUUID().toString(), setOf(Role.SUPPORT))}"

    private fun obsoleteRows(caseId: UUID) =
        jdbc
            .sql("select count(*) from answer where case_id = ? and obsolete_at is not null")
            .param(caseId)
            .query(Int::class.java)
            .single()

    private fun packVersion(caseId: UUID) =
        jdbc
            .sql("select rule_pack_version from tax_case where id = ?")
            .param(caseId)
            .query(String::class.java)
            .optional()
            .orElse(null)

    private fun storedComputations(caseId: UUID) =
        jdbc
            .sql("select count(*) from computation where case_id = ?")
            .param(caseId)
            .query(Int::class.java)
            .single()

    /** A case whose stored answers include one the engine now calls obsolete (Q2 without Q1 = a), not yet marked. */
    private fun caseWithStaleAnswer(owner: String): TaxCase {
        val case = newCase(owner)
        val actor = UUID.fromString(owner)
        cases.saveAnswer(case.id, "Q1", "b", actor, null)
        cases.saveAnswer(case.id, "Q2", "x", actor, null)
        return cases.find(case.id)!!
    }

    @Test
    fun `a break-glass token lists the cases of its user only, and staff without one get none`() {
        val target = user()
        val other = user()
        val case = newCase(target)
        newCase(other)
        val listed = body(getJson("/v1/cases", breakGlass(target)).andExpect { status { isOk() } })
        listed.map { it["id"].asText() } shouldContainExactly listOf(case.id.toString())
        body(getJson("/v1/cases", staff()).andExpect { status { isOk() } }).toList().shouldBeEmpty()
        body(getJson("/v1/cases", breakGlass(user())).andExpect { status { isOk() } }).toList().shouldBeEmpty()
    }

    @Test
    fun `a break-glass read leaves answers and version unchanged`() {
        val owner = user()
        val case = caseWithStaleAnswer(owner)
        val before = version(case.id)
        val pack = packVersion(case.id)
        engine.packVersion = "2026.9.9"
        val token = breakGlass(owner)

        val answers = body(getJson("/v1/cases/${case.id}/answers", token).andExpect { status { isOk() } })
        answers["answers"]["Q1"].asText() shouldBe "b"
        answers["answers"]["Q2"].asText() shouldBe "x"
        answers["case"]["version"].asInt() shouldBe before
        val interview = body(getJson("/v1/cases/${case.id}/interview", token).andExpect { status { isOk() } })
        interview["answers"].has("Q2") shouldBe false
        getJson("/v1/cases/${case.id}/computation", token).andExpect { status { isOk() } }
        getJson("/v1/cases/${case.id}/missing", token).andExpect { status { isOk() } }
        getJson("/v1/cases/${case.id}/documents", token).andExpect { status { isOk() } }

        version(case.id) shouldBe before
        obsoleteRows(case.id) shouldBe 0
        packVersion(case.id) shouldBe pack
        storedComputations(case.id) shouldBe 0

        // the owner's own interview still tidies
        getJson("/v1/cases/${case.id}/interview", bearer(owner)).andExpect { status { isOk() } }
        obsoleteRows(case.id) shouldBe 1
        packVersion(case.id) shouldBe "2026.9.9"
    }

    @Test
    fun `a delegate who may only read does not tidy either, and break-glass cannot read another user's answers`() {
        val owner = user()
        val case = caseWithStaleAnswer(owner)
        getJson("/v1/cases/${case.id}/interview", delegated(owner, Scopes.CASE_READ)).andExpect { status { isOk() } }
        obsoleteRows(case.id) shouldBe 0
        getJson("/v1/cases/${case.id}/answers", delegated(owner, Scopes.CASE_READ)).andExpect { status { isOk() } }
        getJson("/v1/cases/${case.id}/answers", breakGlass(user())).andExpect { status { isForbidden() } }
        getJson("/v1/cases/${case.id}/answers", staff()).andExpect { status { isForbidden() } }
    }
}
