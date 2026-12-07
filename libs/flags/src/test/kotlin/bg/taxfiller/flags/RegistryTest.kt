package bg.taxfiller.flags

import bg.taxfiller.flags.model.FlagType
import bg.taxfiller.flags.registry.FlagRegistry
import bg.taxfiller.flags.registry.InvalidRegistryException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import java.io.File
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

class RegistryTest {
    private fun clockAt(day: String): Clock = Clock.fixed(Instant.parse("${day}T12:00:00Z"), ZoneOffset.UTC)

    private fun entry(
        key: String,
        extra: String = "",
    ) = """
        flags:
          $key:
            description: d
            owner: o
            type: boolean
            default: false
            client: true
            removeBy: '2027-01-01'
        $extra
        """.trimIndent()

    @Test
    fun `the packed registry has all the flags`() {
        val registry = FlagRegistry.fromClasspath()
        registry.definitions.map { it.key }.shouldContainExactlyInAnyOrder(
            "questionnaire.guide",
            "questionnaire.question_urls",
            "questionnaire.desktop_block_page",
            "documents.qr_handoff",
            "email.reminders",
            "cookies.consent_banner",
            "accountant.network",
            "client.min_version_ios",
            "client.min_version_android",
            "client.min_version_web",
            "firm.practice",
        )
        registry.find("questionnaire.guide")!!.default shouldBe true
        registry.find("email.reminders")!!.client shouldBe false
    }

    @Test
    fun `the packed registry is the repository registry`() {
        val file = File(System.getProperty("flags.dir"), "registry.yaml").readText()
        FlagRegistry.parse(file).definitions shouldBe FlagRegistry.fromClasspath().definitions
    }

    @Test
    fun `no real flag is past its removal date`() {
        val today = LocalDate.now(Clock.systemUTC())
        FlagRegistry.fromClasspath().expired(today).map { it.key } shouldBe emptyList()
    }

    @Test
    fun `a flag past its removal date is reported, on the day itself it is not`() {
        val registry = FlagRegistry.parse(entry("area.thing"))
        registry.expired(LocalDate.now(clockAt("2027-01-01"))) shouldBe emptyList()
        registry.expired(LocalDate.now(clockAt("2027-01-02"))).map { it.key } shouldBe listOf("area.thing")
    }

    @Test
    fun `a variant flag keeps its variants`() {
        val yaml =
            """
            flags:
              area.mode:
                description: d
                owner: o
                type: variant
                variants: [a, b]
                default: b
                client: false
                removeBy: '2027-01-01'
            """.trimIndent()
        val flag = FlagRegistry.parse(yaml).find("area.mode")!!
        flag.type shouldBe FlagType.VARIANT
        flag.variants shouldBe listOf("a", "b")
        flag.default shouldBe "b"
    }

    @Test
    fun `bad keys, types, defaults and dates are refused with every problem listed`() {
        val yaml =
            """
            flags:
              Bad:
                description: d
                owner: o
                type: boolean
                default: false
                client: true
                removeBy: '2027-01-01'
              a.b:
                description: d
                owner: o
                type: number
                default: 1
                client: true
                removeBy: '31.12.2027'
              a.c:
                description: ''
                owner: o
                type: boolean
                default: 'yes'
                client: true
                removeBy: '2027-01-01'
                extra: 1
            """.trimIndent()
        val message = shouldThrow<InvalidRegistryException> { FlagRegistry.parse(yaml) }.message!!
        message shouldContain "Bad: key must be area.behaviour"
        message shouldContain "a.b: type must be boolean or variant"
        message shouldContain "a.b: removeBy must be a quoted ISO date"
        message shouldContain "a.c: description is required"
        message shouldContain "a.c: unknown field extra"
        message shouldContain "a.c: a boolean flag has a boolean default"
    }

    @Test
    fun `a file without a flags mapping is refused`() {
        shouldThrow<InvalidRegistryException> { FlagRegistry.parse("nothing: here") }
    }
}
