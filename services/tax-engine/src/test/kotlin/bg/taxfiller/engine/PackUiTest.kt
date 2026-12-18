package bg.taxfiller.engine

import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.PackUi
import bg.taxfiller.engine.rules.RulePack
import bg.taxfiller.security.TestTokens
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.maps.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get

/** The country wording of the screens (CY18): the `ui` section of a pack's messages, served country-neutrally. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class PackUiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private fun bearer() = "Bearer ${tokens.user("user-1")}"

    @Test
    fun `texts come out by language, then key`() {
        val yaml =
            """
            issues: {}
            ui:
              details.pid:
                bg: 'ЕГН'
                en: 'EGN'
              authority:
                name:
                  bg: 'НАП'
            """.trimIndent()
        val ui = PackUi.parse(yaml.toByteArray())
        ui["bg"] shouldBe mapOf("details.pid" to "ЕГН", "authority.name" to "НАП")
        ui["en"] shouldBe mapOf("details.pid" to "EGN")
    }

    @Test
    fun `no file, no section or an empty file is no wording`() {
        PackUi.parse(null).shouldBeEmpty()
        PackUi.parse("issues: {}".toByteArray()).shouldBeEmpty()
        PackUi.parse("".toByteArray()).shouldBeEmpty()
    }

    @Test
    fun `a section that is not texts is refused`() {
        shouldThrow<IllegalArgumentException> { PackUi.parse("ui:\n  a: x".toByteArray()) }
        shouldThrow<IllegalArgumentException> { PackUi.parse("ui: x".toByteArray()) }
    }

    @Test
    fun `the Bulgarian pack serves its wording with its version`() {
        mvc.get("/v1/BG/2026/ui") { header("Authorization", bearer()) }.andExpect {
            status { isOk() }
            jsonPath("$.country") { value("BG") }
            jsonPath("$.taxYear") { value(2026) }
            jsonPath("$.packVersion") { value(PackPaths.of(2026).let { RulePack.load(it).version }) }
            jsonPath("$.messages.bg['details.pid']") { value("ЕГН или ЛНЧ") }
            jsonPath("$.messages.en['interview.outcomeNotAdvice']") {
                value("This is not legal advice. Check with the tax authority (NRA) or an accountant.")
            }
        }
    }

    @Test
    fun `a call needs a token and a pack that exists`() {
        mvc.get("/v1/BG/2026/ui").andExpect { status { isUnauthorized() } }
        mvc.get("/v1/BG/1999/ui") { header("Authorization", bearer()) }.andExpect { status { isNotFound() } }
    }
}
