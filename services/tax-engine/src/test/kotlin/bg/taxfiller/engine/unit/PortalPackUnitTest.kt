package bg.taxfiller.engine.unit

import bg.taxfiller.engine.rules.DeadlinePack
import bg.taxfiller.engine.rules.DocumentField
import bg.taxfiller.engine.rules.DocumentRule
import bg.taxfiller.engine.rules.DocumentRules
import bg.taxfiller.engine.rules.DueRule
import bg.taxfiller.engine.rules.PaymentPack
import bg.taxfiller.engine.rules.PlainText
import bg.taxfiller.jurisdiction.LocalText
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.nulls.shouldBeNull
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** AF58: the portal fields of a document type (`why`, `where`, `availableFrom`, `portalKind`), checked and resolved. */
class DocumentPortalFieldsUnitTest {
    private val questions = UnitFixtures.pack()
    private val field = DocumentField("name", lt("Име", "Name"), "text")

    private fun rule(
        type: String,
        why: LocalText? = null,
        where: LocalText? = null,
        availableFrom: DueRule? = null,
        portalKind: String? = null,
    ) = DocumentRule(
        type,
        lt("Документ", "Document"),
        lt("Помощ", "Help"),
        why = why,
        where = where,
        availableFrom = availableFrom,
        portalKind = portalKind,
    )

    private fun rules(vararg list: DocumentRule) = DocumentRules(list.toList(), list.associate { it.docType to listOf(field) })

    private fun refused(rules: DocumentRules) = shouldThrow<IllegalArgumentException> { rules.validate(questions) }.message ?: ""

    @Test
    fun `absent fields leave the texts out, the date out and the kind other`() {
        val doc = rules(rule("plain")).required(emptyMap(), 2031).single()
        doc.why.shouldBeNull()
        doc.where.shouldBeNull()
        doc.availableFrom.shouldBeNull()
        doc.portalKind shouldBe "other"
    }

    @Test
    fun `the fields are resolved, the date counted from the end of the tax year`() {
        val r =
            rules(
                rule(
                    "cert",
                    why = lt("Защо", "Why"),
                    where = lt("Откъде", "Where"),
                    availableFrom = DueRule(1, "31"),
                    portalKind = "certificate",
                ),
                rule("idcard", availableFrom = DueRule(2, "last"), portalKind = "id"),
            )
        r.validate(questions)
        val docs = r.required(emptyMap(), 2031).associateBy { it.docType }
        docs.getValue("cert").availableFrom shouldBe LocalDate.parse("2032-01-31")
        docs.getValue("cert").why shouldBe lt("Защо", "Why")
        docs.getValue("cert").where shouldBe lt("Откъде", "Where")
        docs.getValue("cert").portalKind shouldBe "certificate"
        docs.getValue("idcard").availableFrom shouldBe LocalDate.parse("2032-02-29")
        docs.getValue("idcard").portalKind shouldBe "id"
    }

    @Test
    fun `without a tax year the date is not resolved (the missing-documents count needs none)`() {
        rules(rule("cert", availableFrom = DueRule(1, "31")))
            .required(emptyMap())
            .single()
            .availableFrom
            .shouldBeNull()
    }

    @Test
    fun `every display group is accepted and an unknown one is refused`() {
        DocumentRules.PORTAL_KINDS.forEach { rules(rule("a", portalKind = it)).validate(questions) }
        refused(rules(rule("a", portalKind = "passport"))) shouldContain "portalKind 'passport'"
    }

    @Test
    fun `an availableFrom outside the due shape is refused, and a day the month does not have fails with the year`() {
        refused(rules(rule("a", availableFrom = DueRule(25, "1")))) shouldContain "monthsAfterPeriod must be 0 to 24"
        refused(rules(rule("a", availableFrom = DueRule(1, "32")))) shouldContain "day must be 1 to 31"
        refused(rules(rule("a", availableFrom = DueRule(1, "first")))) shouldContain "day must be 1 to 31"
        val february = rules(rule("a", availableFrom = DueRule(2, "30")))
        february.validate(questions)
        shouldThrow<IllegalArgumentException> { february.validateDates(2031) }.message shouldContain "document a: no such date"
    }

    @Test
    fun `why and where holding a placeholder or an amount are refused`() {
        refused(rules(rule("a", why = lt("Защо {name}", "Why")))) shouldContain "a.why.bg holds a placeholder"
        refused(rules(rule("a", where = lt("Откъде", "From {{payer}}")))) shouldContain "a.where.en holds a placeholder"
        refused(rules(rule("a", why = lt("Защо", "Up to 500 EUR")))) shouldContain "a.why.en holds an amount"
        refused(rules(rule("a", where = lt("До 100 лв.", "Where")))) shouldContain "a.where.bg holds an amount"
    }
}

/** The plain-text rule of texts for people outside a computation (AF58, AF60). */
class PlainTextUnitTest {
    private fun problems(text: String) = PlainText.problems("t", LocalText(mapOf("en" to text)))

    @Test
    fun `plain sentences pass, articles, days and fictional language marks included`() {
        problems("Ask your employer. It is issued after the year ends.").shouldBeEmpty()
        problems("Certificate under art. 45(1), within 30 days, after 1 March.").shouldBeEmpty()
        problems("[[Ask your employer after the year ends.]]").shouldBeEmpty()
        problems("Europe and euro area rules apply.").shouldBeEmpty()
    }

    @Test
    fun `placeholders of every template style are refused`() {
        listOf("Hi {name}", "Hi {{name}}", "Hi \${name}", "Hi %s", "Hi %1\$s", "Pay %d").forEach {
            problems(it) shouldHaveSize 1
        }
    }

    @Test
    fun `amounts with a currency before or after, and money with two decimals, are refused`() {
        listOf("500 EUR", "EUR 500", "€500", "500€", "100 лв.", "100 лева", "20 евро", "BGN 10", "pay 12.50", "pay 12,50").forEach {
            problems(it).single() shouldContain "holds an amount"
        }
    }
}

/** AF60: `payment.yaml` read and checked against the year's deadlines. */
class PaymentPackUnitTest {
    private val deadlines = DeadlinePack.parse(DeadlineCalendarUnitTest.BASE)

    private fun reason(yaml: String): String {
        val e = shouldThrow<IllegalArgumentException> { PaymentPack.parse(yaml).validate(deadlines, 2031) }
        return generateSequence<Throwable>(e) { it.cause }.last().message ?: ""
    }

    @Test
    fun `the due date is the yearly deadline and the discount ends on its own day`() {
        val pack = PaymentPack.parse(BASE)
        pack.validate(deadlines, 2031)
        pack.dueDate(deadlines) shouldBe LocalDate.parse("2032-04-30")
        pack.discountUntil(2031) shouldBe LocalDate.parse("2032-03-31")
        pack.annualReturn.verify shouldBe true
        pack.texts().map { it.first } shouldBe
            listOf("annualReturn.payee", "annualReturn.refund.text", "annualReturn.discount.condition")
    }

    @Test
    fun `without a discount there is no discount date and no condition text`() {
        val pack = PaymentPack.parse(BASE.substringBefore("  discount:") + BASE.substringAfter("condition: { bg: 'Рано', en: 'Early' }\n"))
        pack.validate(deadlines, 2031)
        pack.annualReturn.discount.shouldBeNull()
        pack.discountUntil(2031).shouldBeNull()
        pack.texts() shouldHaveSize 2
    }

    @Test
    fun `an unknown or a monthly deadline is refused`() {
        reason(BASE.replace("deadline: annual", "deadline: nothing")) shouldContain "unknown deadline 'nothing'"
        reason(BASE.replace("deadline: annual", "deadline: vat")) shouldContain "'vat' is not a yearly one"
    }

    @Test
    fun `account and payment code shapes are checked`() {
        reason(BASE.replace("'BG00XXXX00000000000000'", "'not an iban'")) shouldContain "iban is not an IBAN shape"
        reason(BASE.replace("'110000'", "'11 00'")) shouldContain "paymentCode"
    }

    @Test
    fun `a discount day outside the shape or one the month does not have is refused`() {
        reason(BASE.replace("{ monthsAfterPeriod: 3, day: 31 }", "{ monthsAfterPeriod: 3, day: 32 }")) shouldContain "day must be 1 to 31"
        reason(BASE.replace("{ monthsAfterPeriod: 3, day: 31 }", "{ monthsAfterPeriod: 4, day: 31 }")) shouldContain "no such date"
    }

    @Test
    fun `texts with a placeholder or an amount are refused`() {
        reason(BASE.replace("en: 'Refund'", "en: 'Refund of {amount}'")) shouldContain "refund.text.en holds a placeholder"
        reason(BASE.replace("en: 'Early'", "en: 'Up to 500 EUR'")) shouldContain "discount.condition.en holds an amount"
    }

    companion object {
        val BASE =
            """
            annualReturn:
              payee: { bg: 'Агенция', en: 'Agency' }
              iban: 'BG00XXXX00000000000000'
              paymentCode: '110000'
              due: { deadline: annual }
              discount:
                rate: discount.rate
                cap: discount.cap
                until: { monthsAfterPeriod: 3, day: 31 }
                condition: { bg: 'Рано', en: 'Early' }
              refund:
                text: { bg: 'Връщане', en: 'Refund' }

            """.trimIndent()
    }
}
