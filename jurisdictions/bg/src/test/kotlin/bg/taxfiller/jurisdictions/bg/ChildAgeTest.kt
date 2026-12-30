package bg.taxfiller.jurisdictions.bg

import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdictions.bg.testing.Synthetic
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** L3-01: a child counts for the reliefs from the year of birth to the year of turning 18 (чл. 22в, ал. 2 and 7; чл. 22г, ал. 2). */
class ChildAgeTest {
    private val rules = BgDetailsRules()
    private val synthetic = Synthetic()

    private fun problems(
        pack: JurisdictionPack,
        born: LocalDate,
        disabled: Boolean = false,
        foreigner: Boolean = false,
    ): List<Pair<String, String>> {
        val child =
            mapOf(
                "firstName" to "Дете",
                "lastName" to "Фамилия",
                "personalId" to if (foreigner) synthetic.lnch() else synthetic.egn(born),
                "birthDate" to if (foreigner) born.toString() else null,
                "residence" to "BG",
                "role" to "parent",
                "notInStateCare" to true,
                "disabled" to disabled,
            )
        return rules.validate(pack, mapOf("children" to listOf(child))).map { it.field to it.code }
    }

    @Test
    fun `a child who turned 18 the year before is refused, one who turned 18 in the year counts`() {
        problems(TestPacks.bg2026, LocalDate.of(2007, 12, 31)) shouldContainExactly listOf("children[0].personalId" to CODE)
        problems(TestPacks.bg2026, LocalDate.of(2008, 6, 1)).shouldBeEmpty()
        problems(TestPacks.bg2025, LocalDate.of(2006, 12, 31)) shouldContainExactly listOf("children[0].personalId" to CODE)
        // 18 in 2025: counts for 2025 and no more for 2026
        problems(TestPacks.bg2025, LocalDate.of(2007, 12, 31)).shouldBeEmpty()
    }

    @Test
    fun `a child born in the year counts, one born after it does not`() {
        problems(TestPacks.bg2025, LocalDate.of(2025, 12, 31)).shouldBeEmpty()
        problems(TestPacks.bg2025, LocalDate.of(2026, 1, 1)) shouldContainExactly listOf("children[0].personalId" to CODE)
    }

    @Test
    fun `a foreigner's age comes from the birth date typed`() {
        problems(TestPacks.bg2026, LocalDate.of(2007, 3, 1), foreigner = true) shouldContainExactly listOf("children[0].birthDate" to CODE)
        problems(TestPacks.bg2026, LocalDate.of(2010, 3, 1), foreigner = true).shouldBeEmpty()
    }

    @Test
    fun `a child who is 18 on 1 January itself gives the relief for children but not the one for a disability`() {
        val born = LocalDate.of(2008, 1, 1)
        problems(TestPacks.bg2026, born).shouldBeEmpty()
        problems(TestPacks.bg2026, born, disabled = true) shouldContainExactly listOf("children[0].disabled" to CODE)
        problems(TestPacks.bg2026, LocalDate.of(2008, 1, 2), disabled = true).shouldBeEmpty()
    }

    private companion object {
        const val CODE = "child_age_not_eligible"
    }
}
