package bg.taxfiller.security

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

class TokenClaimsTest {
    @Test
    fun `roles keep catalogue names and drop the rest`() {
        TokenClaims.roles(listOf("TAX_USER", "ROOT", 7, "ANALYST")) shouldBe setOf(Role.TAX_USER, Role.ANALYST)
        TokenClaims.roles("ADMIN") shouldBe emptySet()
        TokenClaims.roles(null) shouldBe emptySet()
    }

    @Test
    fun `scopes come as a string or a list`() {
        TokenClaims.scopes("case:read  case:write") shouldBe setOf("case:read", "case:write")
        TokenClaims.scopes(listOf("case:read", "", 3)) shouldBe setOf("case:read")
        TokenClaims.scopes(42) shouldBe emptySet()
    }

    @Test
    fun `actor and tax years`() {
        TokenClaims.actor(mapOf("sub" to "a-1")) shouldBe "a-1"
        TokenClaims.actor(mapOf("sub" to 1)) shouldBe null
        TokenClaims.actor("a-1") shouldBe null
        TokenClaims.taxYears(listOf(2025, 2026L, "2024")) shouldBe setOf(2025, 2026)
        TokenClaims.taxYears(null) shouldBe emptySet()
    }

    @Test
    fun `the break-glass claim needs its id, ticket and user`() {
        TokenClaims.breakGlass(mapOf("id" to "s-1", "ticket" to "T-1", "sub" to "u-1")) shouldBe BreakGlassClaim("s-1", "T-1", "u-1")
        TokenClaims.breakGlass(mapOf("id" to "s-1", "ticket" to "T-1")) shouldBe null
        TokenClaims.breakGlass(mapOf("id" to "s-1", "ticket" to " ", "sub" to "u-1")) shouldBe null
        TokenClaims.breakGlass("T-1") shouldBe null
        TokenClaims
            .principal(
                mapOf("sub" to "s", "bg" to mapOf("id" to "s-1", "ticket" to "T-1", "sub" to "u-1")),
            ).breakGlass
            ?.subject shouldBe
            "u-1"
    }
}
