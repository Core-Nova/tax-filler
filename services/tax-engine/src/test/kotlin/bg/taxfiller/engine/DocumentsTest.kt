package bg.taxfiller.engine

import bg.taxfiller.security.TestTokens
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post

class DocumentRulesTest {
    private val questions = RulePack.load(2026)
    private val rules = DocumentRules.load(2026, questions)

    private fun docs(vararg answers: Pair<String, Any?>) = rules.required(mapOf(*answers)).associateBy { it.docType }

    @Test
    fun `an employee with two employers needs two employer certificates`() {
        val d = docs("S1" to listOf("employed"), "E1" to "2")
        d.getValue("sb_45_1").required shouldBe true
        d.getValue("sb_45_1").count shouldBe 2
        d.getValue("sb_45_1").because shouldContainExactly listOf("S1")
        d.containsKey("sb_45_4") shouldBe false
    }

    @Test
    fun `three or more employers count as three`() {
        docs("S1" to listOf("employed"), "E1" to "3+").getValue("sb_45_1").count shouldBe 3
        docs("S1" to listOf("employed")).getValue("sb_45_1").count shouldBe 1
    }

    @Test
    fun `a freelancer paid by companies needs the other-income certificate and may add payment slips`() {
        val d = docs("S1" to listOf("freelance"), "F2" to listOf("companies", "individuals"))
        d.getValue("sb_45_4").required shouldBe true
        d.getValue("sb_45_4").because shouldContainExactly listOf("F2", "R2")
        d.getValue("smetka_izplateni_sumi").required shouldBe false
        d.getValue("smetka_izplateni_sumi").count shouldBe 1
        d.containsKey("sb_45_1") shouldBe false
    }

    @Test
    fun `a company tenant needs the other-income certificate`() {
        docs("S1" to listOf("rent"), "R2" to "company").getValue("sb_45_4").required shouldBe true
        docs("S1" to listOf("rent"), "R2" to "individual").containsKey("sb_45_4") shouldBe false
    }

    @Test
    fun `the other parent declaration is needed only when the child relief question is answered no`() {
        docs("L1" to "no").getValue("parent_declaration").required shouldBe true
        docs("L1" to "yes").containsKey("parent_declaration") shouldBe false
    }

    @Test
    fun `employers, sold properties and donations may be added beyond the count and are named by a text field`() {
        val d =
            docs(
                "S1" to listOf("employed", "realestate"),
                "E1" to "3+",
                "P1" to listOf("realestate"),
                "L6" to "yes",
            )
        d.getValue("sb_45_1").repeatable shouldBe true
        d.getValue("sb_45_1").labelField shouldBe "employer_name"
        d.getValue("notary_deed").labelField shouldBe "property_name"
        d.getValue("donation").required shouldBe true
        d.getValue("donation").repeatable shouldBe true
        d.getValue("donation").count shouldBe null
        docs("L6" to "no").containsKey("donation") shouldBe false
    }

    @Test
    fun `the donation recipient class is a choice of low, mid and high`() {
        val field = rules.fieldsOf("donation")!!.fields.single { it.key == "recipient_class" }
        field.type shouldBe "choice"
        field.required shouldBe true
        field.options!!.map { it.value } shouldContainExactly listOf("low", "mid", "high")
        rules
            .fieldsOf("donation")!!
            .fields
            .single { it.key == "amount" }
            .options shouldBe null
    }

    @Test
    fun `with no answers only the optional documents are listed`() {
        val d = rules.required(emptyMap())
        d.map { it.docType } shouldContainExactly listOf("nra_income_statement", "other")
        d.none { it.required } shouldBe true
        d.first { it.docType == "other" }.count shouldBe null
    }

    @Test
    fun `every document type has labels in both languages and a known field type`() {
        rules.documents.forEach { d ->
            val fields = rules.fieldsOf(d.docType)!!.fields
            (fields.isNotEmpty()) shouldBe true
            fields.forEach {
                (it.label.bg.isNotBlank() && it.label.en.isNotBlank()) shouldBe true
                (it.type in DocumentRules.FIELD_TYPES) shouldBe true
            }
        }
        rules.fieldsOf("nothing") shouldBe null
    }

    @Test
    fun `labels cover the fields the scanner templates extract`() {
        val expected =
            mapOf(
                "sb_45_1" to
                    setOf(
                        "employer_name",
                        "employer_eik",
                        "main_employer",
                        "employee_name",
                        "employee_egn",
                        "tax_year",
                        "income_code",
                        "taxable_income",
                        "contributions_withheld",
                        "advance_tax",
                        "annual_tax_base",
                        "relief_working_capacity",
                        "relief_voluntary_pension",
                        "relief_voluntary_insurance",
                        "relief_pension_service",
                        "relief_donations",
                        "relief_children",
                        "relief_children_disabled",
                        "tax_total",
                        "other_1_eik",
                        "other_1_code",
                        "other_1_income",
                        "other_1_contributions",
                        "other_2_eik",
                        "other_2_code",
                        "other_2_income",
                        "other_2_contributions",
                    ),
                "sb_45_4" to
                    setOf(
                        "payer_name",
                        "payer_eik",
                        "recipient_name",
                        "recipient_egn",
                        "income_code",
                        "tax_year",
                        "amount_q1",
                        "amount_q2",
                        "amount_q3",
                        "amount_q4",
                        "gross_total",
                        "statutory_expenses",
                        "contributions_withheld",
                        "tax_withheld",
                    ),
                "smetka_izplateni_sumi" to
                    setOf(
                        "payer_name",
                        "payer_eik",
                        "recipient_name",
                        "recipient_egn",
                        "payment_date",
                        "gross_amount",
                        "expense_percent",
                        "taxable_income",
                        "contributions_withheld",
                        "tax_withheld",
                        "net_amount",
                        "payout_iban",
                        "self_insured",
                    ),
            )
        expected.forEach { (type, keys) ->
            rules
                .fieldsOf(type)!!
                .fields
                .map { it.key }
                .toSet() shouldBe keys
        }
    }
}

@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class DocumentsApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    private fun bearer() = "Bearer ${tokens.user("user-1")}"

    @Test
    fun `required documents need a token`() {
        mvc
            .post("/v1/2026/documents/required") {
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{}}"""
            }.andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `required documents come back in the contract shape`() {
        mvc
            .post("/v1/2026/documents/required") {
                header("Authorization", bearer())
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{"S1":["employed"],"E1":"2"}}"""
            }.andExpect {
                status { isOk() }
                jsonPath("$.documents[0].docType") { value("sb_45_1") }
                jsonPath("$.documents[0].required") { value(true) }
                jsonPath("$.documents[0].count") { value(2) }
                jsonPath("$.documents[0].title.en") { value("Employer certificate") }
                jsonPath("$.documents[0].because[0]") { value("S1") }
            }
    }

    @Test
    fun `an unsupported year is not found`() {
        mvc
            .post("/v1/2031/documents/required") {
                header("Authorization", bearer())
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{}}"""
            }.andExpect { status { isNotFound() } }
    }

    @Test
    fun `field labels are served per document type`() {
        mvc
            .get("/v1/2026/documents/fields/sb_45_4") {
                header("Authorization", bearer())
            }.andExpect {
                status { isOk() }
                jsonPath("$.docType") { value("sb_45_4") }
                jsonPath("$.scanned") { value(true) }
                jsonPath("$.fields[10].key") { value("gross_total") }
            }
        mvc
            .get("/v1/2026/documents/fields/unknown") {
                header("Authorization", bearer())
            }.andExpect { status { isNotFound() } }
    }
}
