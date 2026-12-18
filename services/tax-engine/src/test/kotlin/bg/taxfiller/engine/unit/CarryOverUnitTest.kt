package bg.taxfiller.engine.unit

import bg.taxfiller.engine.dto.CarryOverRequest
import bg.taxfiller.engine.dto.CarryOverSkip
import bg.taxfiller.engine.dto.CarryOverSuggestion
import bg.taxfiller.engine.rules.CarryOverMap
import bg.taxfiller.engine.rules.CarryOverTransform
import bg.taxfiller.engine.rules.Interview
import bg.taxfiller.engine.rules.RulePack
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.CarryOverService
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import org.springframework.http.HttpStatus

/** `carryover.yaml` read from text against a made-up pack: what is accepted and what is refused at load (CY08). */
class CarryOverMapUnitTest {
    private val questions = UnitFixtures.pack()
    private val key = UnitFixtures.key2032

    private fun parse(yaml: String) = CarryOverMap.parse(yaml.trimIndent(), key, questions)

    private fun reason(yaml: String): String = shouldThrow<IllegalArgumentException> { parse(yaml) }.message ?: ""

    @Test
    fun `the short form copies an answer to a question, null leaves it out, the long form names the transform`() {
        val map =
            parse(
                """
                from: BG/2031
                answers:
                  A1: A1
                  A2: { to: A2, transform: copy }
                  A3:
                  A4: { to: A4 }
                """,
            )
        map.from shouldBe JurisdictionKey.of("BG", 2031)
        map.rule("A1")!!.to shouldBe "A1"
        map.rule("A2")!!.transform shouldBe CarryOverTransform.COPY
        map.rule("A3")!!.to.shouldBeNull()
        map.rule("A4")!!.to shouldBe "A4"
    }

    @Test
    fun `an answer may go to a question with another key`() {
        parse("from: BG/2031\nanswers:\n  OLD_KEY: A5\n").rule("OLD_KEY")!!.to shouldBe "A5"
    }

    @Test
    fun `an answer the map does not list has no rule`() {
        parse("from: BG/2031\nanswers:\n  A1: A1\n").rule("A2").shouldBeNull()
    }

    @Test
    fun `the map must come from the year before in the same country`() {
        reason("from: BG/2030\nanswers:\n  A1: A1\n") shouldContain "from must be BG/2031, not BG/2030"
        reason("from: DE/2031\nanswers:\n  A1: A1\n") shouldContain "from must be BG/2031"
        reason("from: BG/2032\nanswers:\n  A1: A1\n") shouldContain "from must be BG/2031"
    }

    @Test
    fun `from must name a pack as country and year`() {
        reason("answers:\n  A1: A1\n") shouldContain "from must name a pack"
        reason("from: 2031\nanswers:\n  A1: A1\n") shouldContain "from must name a pack"
    }

    @Test
    fun `the file is a map with only from and answers`() {
        reason("- a\n- b\n") shouldContain "not a map"
        reason("from: BG/2031\nanswers:\n  A1: A1\nextra: 1\n") shouldContain "only from and answers are allowed"
        reason("from: BG/2031\nanswers: [A1]\n") shouldContain "answers must be a map"
    }

    @Test
    fun `a rule has only to and transform, and a to`() {
        reason("from: BG/2031\nanswers:\n  A1: { to: A1, colour: red }\n") shouldContain "A1 may have only to and transform"
        reason("from: BG/2031\nanswers:\n  A1: { transform: copy }\n") shouldContain "A1 has no to"
        reason("from: BG/2031\nanswers:\n  A1: 5\n") shouldContain "A1 must map to a key, null or { to, transform }"
    }

    @Test
    fun `only the copy transform exists`() {
        reason("from: BG/2031\nanswers:\n  A1: { to: A1, transform: double }\n") shouldContain "unknown transform 'double'"
        CarryOverTransform.of("copy") shouldBe CarryOverTransform.COPY
    }

    @Test
    fun `keys are plain identifiers`() {
        reason("from: BG/2031\nanswers:\n  'a b': A1\n") shouldContain "'a b' is not a question key"
        reason("from: BG/2031\nanswers:\n  A1: 'x-y'\n") shouldContain "'x-y' is not a question key"
    }

    @Test
    fun `two answers cannot fill one question, and a target must be a question of this year`() {
        reason("from: BG/2031\nanswers:\n  A1: A1\n  OTHER: A1\n") shouldContain "A1 is the target of two answers"
        reason("from: BG/2031\nanswers:\n  A1: GHOST\n") shouldContain "GHOST is not a question of BG/2032"
    }

    @Test
    fun `a pack folder without the file has no map`() {
        CarryOverMap.exists(JurisdictionKey.of("ZZ", 1999)) shouldBe false
        shouldThrow<IllegalArgumentException> { CarryOverMap.load(JurisdictionKey.of("ZZ", 1999), questions) }.message shouldContain
            "no carryover.yaml"
    }
}

/** Prefill suggestions from last year's answers, with the rule packs stood in for by Mockito and a made-up pack. */
class CarryOverServiceUnitTest {
    private val packs = mock(RulePacks::class.java)
    private val pack: RulePack = UnitFixtures.pack()
    private val key = UnitFixtures.key2032
    private val service = CarryOverService(packs)

    init {
        val map =
            CarryOverMap.parse(
                """
                from: BG/2031
                answers:
                  A1: A1
                  A2: A2
                  A3: A3
                  A4:
                  A5: A5
                """.trimIndent(),
                key,
                pack,
            )
        `when`(packs.carryOver(key)).thenReturn(map)
        `when`(packs.interview(key)).thenReturn(Interview(pack))
        `when`(packs.pack(key)).thenReturn(pack)
        `when`(packs.checksum(key)).thenReturn("checksum-1")
    }

    @Test
    fun `listed answers become suggestions sorted by key and carry the key they came from`() {
        val r = service.suggest(key, CarryOverRequest(2031, mapOf("A3" to 2, "A1" to "yes", "A5" to "note")))
        r.suggestions shouldContainExactly
            listOf(CarryOverSuggestion("A1", "yes", "A1"), CarryOverSuggestion("A3", 2, "A3"), CarryOverSuggestion("A5", "note", "A5"))
        r.skipped.shouldBeEmpty()
        r.from shouldBe "BG/2031"
        r.packVersion shouldBe "2031.0.1"
        r.packChecksum shouldBe "checksum-1"
    }

    @Test
    fun `an answer the map does not carry, or lists as not carried, is skipped with the reason only`() {
        val r = service.suggest(key, CarryOverRequest(2031, mapOf("A4" to "50", "UNLISTED" to "x")))
        r.suggestions.shouldBeEmpty()
        r.skipped shouldContainExactly listOf(CarryOverSkip("A4", "not_carried"), CarryOverSkip("UNLISTED", "not_carried"))
    }

    @Test
    fun `a null answer is skipped as not answered`() {
        service.suggest(key, CarryOverRequest(2031, mapOf("A1" to null))).skipped shouldContainExactly
            listOf(CarryOverSkip("A1", "not_answered"))
    }

    @Test
    fun `a value this year's question refuses is skipped with the code and never echoed`() {
        val r = service.suggest(key, CarryOverRequest(2031, mapOf("A1" to "maybe", "A3" to 9, "A5" to "far too long a note")))
        r.suggestions.shouldBeEmpty()
        r.skipped shouldContainExactly
            listOf(
                CarryOverSkip("A1", "invalid", "not_an_option"),
                CarryOverSkip("A3", "invalid", "too_large"),
                CarryOverSkip("A5", "invalid", "too_long"),
            )
    }

    @Test
    fun `answers of another year are refused with 422 and nothing is looked at`() {
        val e = shouldThrow<ProblemException> { service.suggest(key, CarryOverRequest(2029, mapOf("A1" to "yes"))) }
        e.status shouldBe HttpStatus.UNPROCESSABLE_ENTITY
        e.code shouldBe CarryOverService.YEAR_MISMATCH
        e.detail shouldBe "this pack carries answers of 2031, not 2029"
    }

    @Test
    fun `a pack without a map answers not found`() {
        val other = JurisdictionKey.of("BG", 2040)
        `when`(packs.carryOver(other)).thenThrow(NotFoundException("carryover_not_defined"))
        shouldThrow<NotFoundException> { service.suggest(other, CarryOverRequest(2039)) }.code shouldBe "carryover_not_defined"
    }
}
