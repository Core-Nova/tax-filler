package bg.taxfiller.catalogue

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import java.io.File
import java.math.BigDecimal
import java.time.LocalDate

/** The registrations and certificates of TX14: complete, consistent with the services and with the tax-law skills. */
class RegistrationCatalogueTest {
    private val data = ClasspathRegistrationCatalogues().of("BG")!!
    private val services = ClasspathServiceCatalogues().of("BG")!!
    private val registrations = File(System.getProperty("registrations.skill")).readText()
    private val documents = File(System.getProperty("document-catalogue.skill")).readText()

    @Test
    fun `every kind the product needs is there`() {
        data.types.map { it.key } shouldContainAll
            listOf(
                "company_formation",
                "manager_change",
                "address_change",
                "capital_change",
                "share_transfer",
                "liquidation",
                "fast_closing",
            ) +
            listOf("sole_trader", "freelancer", "vat_registration", "vat_deregistration", "beneficial_owner") +
            listOf("certificate_no_debts", "certificate_status", "certificate_tax_residence")
    }

    @Test
    fun `services and document types exist`() {
        val keys = data.types.map { it.serviceKey } + data.followUps.values.mapNotNull { it.serviceKey }
        keys.filter { services.service(it) == null }.shouldBeEmpty()
        data.types
            .flatMap { it.documents }
            .mapNotNull { it.type }
            .filter { "`$it`" !in documents }
            .shouldBeEmpty()
    }

    @Test
    fun `terms of the register and fees are the skill's`() {
        val terms = (data.types.mapNotNull { it.term } + data.followUps.values.mapNotNull { it.term }).filter { it.rule != null }
        terms.filter { !it.rule!!.startsWith("vat_") }.forEach { term ->
            val row = registrations.lineSequence().first { it.startsWith("| ${term.rule} ") }
            row shouldContain (term.days?.let { "$it days" } ?: "${term.months} month")
            row shouldContain term.law!!
        }
        data.types
            .mapNotNull { it.fee }
            .flatMap { listOf(it.paper, it.electronic) }
            .forEach { registrations shouldContain "€$it" }
    }

    @Test
    fun `everything not read by an accountant is marked, and nothing is a price of the firm`() {
        data.verify shouldBe true
        data.types.mapNotNull { it.term }.all { it.verify } shouldBe true
        data.types.mapNotNull { it.fee }.all { it.verify } shouldBe true
        data.type("manager_change")!!.fee!!.paper shouldBe BigDecimal("15.34")
    }

    @Test
    fun `a term counts days or calendar months`() {
        RegistrationTerm(days = 7).from(LocalDate.of(2027, 2, 25)) shouldBe LocalDate.of(2027, 3, 4)
        RegistrationTerm(months = 1).from(LocalDate.of(2027, 1, 31)) shouldBe LocalDate.of(2027, 2, 28)
    }

    @Test
    fun `an unknown country has none and a wrong file is refused with the reason`() {
        ClasspathRegistrationCatalogues().of("XX") shouldBe null
        val file =
            """
            country: BG
            version: 1
            verify: true
            currency: EUR
            followUps: { a: { name: { bg: "А", en: "A" }, term: { days: 1, months: 1 } } }
            types:
              - { key: x1, group: other, authority: nra, serviceKey: s, name: { bg: "А", en: "A" }, event: { bg: "А", en: "A" }, documents: [], followUps: [b] }
            """.trimIndent()
        val error = shouldThrow<InvalidCatalogueException> { ClasspathRegistrationCatalogues { file.byteInputStream() }.of("BG") }
        error.message!! shouldContain "group other"
        error.message!! shouldContain "follow-up b"
        error.message!! shouldContain "a: term"
    }
}
