package bg.taxfiller.engine

import bg.taxfiller.engine.rules.DocumentRules
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePack
import bg.taxfiller.security.TestTokens
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.time.LocalDate

class DocumentRulesTest {
    private val questions = RulePack.load(PackPaths.of(2026))
    private val rules = DocumentRules.load(PackPaths.of(2026), questions)

    private fun docs(vararg answers: Pair<String, Any?>) = rules.required(mapOf(*answers)).associateBy { it.docType }

    @Test
    fun `an employee with two employers needs two employer certificates`() {
        val d = docs("S1" to listOf("employed"), "E1" to "2")
        d.getValue("sb_45_1").required shouldBe true
        d.getValue("sb_45_1").count shouldBe 2
        d.getValue("sb_45_1").because shouldContainExactly listOf("S1")
        d.containsKey("sb_45_5") shouldBe false
        d.containsKey("smetka_izplateni_sumi") shouldBe false
    }

    @Test
    fun `three or more employers count as three`() {
        docs("S1" to listOf("employed"), "E1" to "3+").getValue("sb_45_1").count shouldBe 3
        docs("S1" to listOf("employed")).getValue("sb_45_1").count shouldBe 1
    }

    @Test
    fun `a freelancer paid by companies needs the payment slips, the annual certificate is optional`() {
        val d = docs("S1" to listOf("freelance"), "F2" to listOf("companies", "individuals"), "F3" to "no")
        val slips = d.getValue("smetka_izplateni_sumi")
        slips.required shouldBe true
        slips.count shouldBe null
        slips.repeatable shouldBe true
        slips.labelField shouldBe "payer_name"
        slips.satisfiedBy shouldBe listOf("sb_45_5", "nra_income_statement")
        d.getValue("sb_45_5").required shouldBe false
        d.getValue("sb_45_5").because shouldContainExactly listOf("F2", "R2")
        d.containsKey("sb_45_1") shouldBe false
    }

    @Test
    fun `a self-insured freelancer is not required to have slips or a certificate, both stay listed`() {
        val d = docs("S1" to listOf("freelance"), "F2" to listOf("companies"), "F3" to "yes")
        d.getValue("smetka_izplateni_sumi").required shouldBe false
        d.getValue("sb_45_5").required shouldBe false
        // DX16: the income is typed per code instead, or taken from the NRA rows
        val own = d.getValue("own_business_income")
        own.required shouldBe true
        own.repeatable shouldBe true
        own.satisfiedBy shouldBe listOf("nra_income_statement")
    }

    @Test
    fun `typed business income is listed for income without a payer document and optional then`() {
        val d = docs("S1" to listOf("freelance"), "F2" to listOf("individuals"), "F3" to "no")
        d.getValue("own_business_income").required shouldBe false
        docs("S1" to listOf("freelance"), "F2" to listOf("companies"), "F3" to "no").containsKey("own_business_income") shouldBe false
    }

    @Test
    fun `the other sources path needs an entry per income, the certificate of a company is optional`() {
        val d = docs("S1" to listOf("other_sources"), "O2" to "both")
        d.getValue("other_income").required shouldBe true
        d.getValue("other_income").satisfiedBy shouldBe listOf("sb_45_7", "nra_income_statement")
        d.getValue("sb_45_7").required shouldBe false
        docs("S1" to listOf("other_sources"), "O2" to "individual").containsKey("sb_45_7") shouldBe false
    }

    @Test
    fun `the NRA statement is one entry per row, and stands in for a missing employer certificate (DX15, DX19)`() {
        val d = docs("S1" to listOf("employed"), "E1" to "1")
        d.getValue("sb_45_1").satisfiedBy shouldBe listOf("nra_income_statement")
        d
            .getValue("sb_45_1")
            .help.byLanguage
            .getValue("bg") shouldContain "справката на НАП"
        val nra = d.getValue("nra_income_statement")
        nra.count shouldBe null
        nra.repeatable shouldBe true
        nra.help.byLanguage.getValue("bg") shouldContain "ПИК"
        nra.help.byLanguage.getValue("bg") shouldContain "КЕП"
        val fields = rules.fieldsOf("nra_income_statement")!!.fields.associateBy { it.key }
        fields.getValue("payer_eik").required shouldBe true
        fields.getValue("amount").required shouldBe true
        fields.getValue("income_code").options!!.map { it.value } shouldContain "606"
        fields.getValue("relief_children").type shouldBe "money"
        // no payslip type: payslips are not a source for the return (finding 17)
        rules.documents.none { it.docType.contains("payslip") } shouldBe true
    }

    @Test
    fun `a company tenant needs the payment slips even when self-insured`() {
        docs("S1" to listOf("rent"), "R2" to "company").getValue("smetka_izplateni_sumi").required shouldBe true
        docs("S1" to listOf("rent"), "R2" to "both", "F3" to "yes").getValue("smetka_izplateni_sumi").required shouldBe true
        docs("S1" to listOf("rent"), "R2" to "company").getValue("sb_45_5").required shouldBe false
        docs("S1" to listOf("rent"), "R2" to "individual").containsKey("smetka_izplateni_sumi") shouldBe false
    }

    @Test
    fun `the retired sb_45_4 is never listed but keeps its fields`() {
        val everything = docs("S1" to listOf("freelance", "rent"), "F2" to listOf("companies"), "R2" to "both")
        everything.containsKey("sb_45_4") shouldBe false
        rules.fieldsOf("sb_45_4")!!.scanned shouldBe false
        rules.fieldsOf("sb_45_4")!!.fields.map { it.key } shouldContain "gross_total"
    }

    @Test
    fun `the other parent declaration is retired, the children relief needs no upload`() {
        docs("S3" to "yes", "L1" to "no", "L2" to "yes").containsKey("parent_declaration") shouldBe false
        rules.fieldsOf("parent_declaration")!!.fields.map { it.key } shouldContain "parent_name"
        rules.documents.single { it.docType == "parent_declaration" }.retired shouldBe true
    }

    @Test
    fun `home repair needs its labour documents, repeatable and named by the issuer`() {
        val d = docs("L9" to "yes").getValue("home_repair_invoice")
        d.required shouldBe true
        d.repeatable shouldBe true
        d.labelField shouldBe "issuer_name"
        docs("L9" to "no").containsKey("home_repair_invoice") shouldBe false
        val fields = rules.fieldsOf("home_repair_invoice")!!.fields.associateBy { it.key }
        fields.keys shouldBe
            setOf("issuer_name", "issuer_eik", "issuer_egn", "document_number", "document_date", "labour_amount", "total_amount")
        fields.getValue("issuer_eik").type shouldBe "eik"
        fields.getValue("issuer_egn").type shouldBe "egn"
        fields.filterValues { it.required }.keys shouldBe setOf("issuer_name", "document_number", "document_date", "labour_amount")
    }

    @Test
    fun `the bank certificate is needed for the young family relief only when both mortgage answers are yes and the spouse leaves it`() {
        docs("L7" to "yes", "L7A" to "yes", "L7C" to "no", "L7B" to "no").getValue("mortgage_bank_certificate").required shouldBe true
        docs("L7" to "yes", "L7A" to "yes", "L7C" to "no", "L7B" to "yes").containsKey("mortgage_bank_certificate") shouldBe false
        docs("L7" to "yes", "L7A" to "unsure").containsKey("mortgage_bank_certificate") shouldBe false
        docs("L7" to "no").containsKey("mortgage_bank_certificate") shouldBe false
        rules
            .fieldsOf("mortgage_bank_certificate")!!
            .fields
            .single { it.key == "interest_on_limit" }
            .required shouldBe true
    }

    @Test
    fun `proof of tax paid abroad is required when tax was paid there`() {
        docs("A3" to "yes").getValue("foreign_tax_proof").required shouldBe true
        docs("A3" to "no").containsKey("foreign_tax_proof") shouldBe false
        rules
            .fieldsOf("foreign_tax_proof")!!
            .fields
            .filter { it.required }
            .map { it.key } shouldContainExactly
            listOf("country", "income_amount", "tax_paid")
    }

    @Test
    fun `the papers that only support the return are optional, scanned and never ask for the other party's number`() {
        val listed =
            mapOf(
                "rental_contract" to docs("S1" to listOf("rent")),
                "property_valuation_certificate" to docs("S1" to listOf("sale"), "P1" to listOf("realestate")),
                "foreign_wage_certificate" to docs("A3" to "yes"),
            )
        listed.forEach { (type, documents) ->
            documents.getValue(type).required shouldBe false
            rules.fieldsOf(type)!!.scanned shouldBe true
            rules.fieldsOf(type)!!.fields.none { it.type == "egn" } shouldBe true
            docs("S1" to listOf("employed"), "A3" to "no").containsKey(type) shouldBe false
        }
    }

    @Test
    fun `a donation also keeps the recipient EIK and the date`() {
        val keys = rules.fieldsOf("donation")!!.fields.map { it.key }
        keys shouldContainExactly listOf("recipient_name", "recipient_class", "amount", "recipient_eik", "donation_date")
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
    fun `the portal fields of 2026 are resolved against the tax year (AF58)`() {
        val d = rules.required(mapOf("S1" to listOf("employed")), 2026).associateBy { it.docType }
        val certificate = d.getValue("sb_45_1")
        certificate.availableFrom shouldBe LocalDate.parse("2027-01-31")
        certificate.portalKind shouldBe "certificate"
        certificate.why!!.byLanguage.getValue("en") shouldBe "Shows your salary and the tax your employer withheld."
        certificate.where!!.byLanguage.keys shouldBe setOf("bg", "en")
        d.getValue("nra_income_statement").availableFrom shouldBe LocalDate.parse("2027-03-01")
        d.getValue("nra_income_statement").portalKind shouldBe "statement"
        d.getValue("other").portalKind shouldBe "other"
        d.getValue("other").why shouldBe null
        d.getValue("other").availableFrom shouldBe null
    }

    @Test
    fun `every listed type but other has why, where and a display group, and only after-year documents a date`() {
        val listed = rules.documents.filterNot { it.retired || it.docType == "other" }
        listed.forEach { d ->
            (d.why != null && d.where != null && d.portalKind != null) shouldBe true
        }
        rules.documents
            .filter { it.availableFrom != null }
            .map { it.docType }
            .toSet() shouldBe
            setOf("sb_45_1", "sb_45_5", "nra_income_statement", "sb_45_7", "broker_statement", "mortgage_bank_certificate")
    }

    @Test
    fun `every document type has labels in both languages and a known field type`() {
        rules.documents.forEach { d ->
            val fields = rules.fieldsOf(d.docType)!!.fields
            (fields.isNotEmpty()) shouldBe true
            fields.forEach {
                (
                    it.label.byLanguage
                        .getValue("bg")
                        .isNotBlank() &&
                        it.label.byLanguage
                            .getValue("en")
                            .isNotBlank()
                ) shouldBe true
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
                "sb_45_5" to
                    setOf(
                        "payer_name",
                        "payer_eik",
                        "recipient_name",
                        "recipient_egn",
                        "tax_year",
                        "income_301",
                        "contributions_301",
                        "tax_301",
                        "income_302_305",
                        "contributions_302_305",
                        "tax_302_305",
                        "code_302_305",
                        "income_306_307",
                        "contributions_306_307",
                        "tax_306_307",
                        "code_306_307",
                        "income_401_403",
                        "tax_401_403",
                        "code_401_403",
                    ),
                "smetka_izplateni_sumi" to
                    setOf(
                        "payer_name",
                        "payer_eik",
                        "recipient_name",
                        "recipient_egn",
                        "contract_number",
                        "contract_date",
                        "quarter",
                        "gross_amount",
                        "statutory_expenses",
                        "taxable_income",
                        "taxable_part",
                        "insurable_income",
                        "contributions_withheld",
                        "advance_base",
                        "tax_withheld",
                        "net_amount",
                        "income_code",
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

    private fun postRequired(token: String) =
        mvc.post("/v1/BG/2026/documents/required") {
            header("Authorization", "Bearer $token")
            contentType = MediaType.APPLICATION_JSON
            content = """{"answers":{"S1":["employed"],"E1":"2"}}"""
        }

    @Test
    fun `required documents need a token`() {
        mvc
            .post("/v1/BG/2026/documents/required") {
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{}}"""
            }.andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `required documents come back in the contract shape`() {
        mvc
            .post("/v1/BG/2026/documents/required") {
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
                jsonPath("$.documents[0].why.en") { value("Shows your salary and the tax your employer withheld.") }
                jsonPath("$.documents[0].where.bg") { exists() }
                jsonPath("$.documents[0].availableFrom") { value("2027-01-31") }
                jsonPath("$.documents[0].portalKind") { value("certificate") }
            }
    }

    @Test
    fun `filing-service's own token with documents rules reads the required documents, other machine tokens are refused`() {
        postRequired(tokens.service("taxfiller-filing-service", setOf("documents:rules"), "tax-engine")).andExpect {
            status { isOk() }
            jsonPath("$.documents[0].docType") { value("sb_45_1") }
            jsonPath("$.documents[0].count") { value(2) }
        }
        postRequired(tokens.service("taxfiller-filing-service", setOf("deadlines:read"), "tax-engine")).andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("service_scope_required") }
        }
        // fetched for another service: refused by the token check before the route
        postRequired(tokens.service("taxfiller-filing-service", setOf("documents:rules"), "filing-service")).andExpect {
            status { isUnauthorized() }
        }
    }

    @Test
    fun `an unsupported year is not found`() {
        mvc
            .post("/v1/BG/2031/documents/required") {
                header("Authorization", bearer())
                contentType = MediaType.APPLICATION_JSON
                content = """{"answers":{}}"""
            }.andExpect { status { isNotFound() } }
    }

    @Test
    fun `field labels are served per document type`() {
        mvc
            .get("/v1/BG/2026/documents/fields/sb_45_5") {
                header("Authorization", bearer())
            }.andExpect {
                status { isOk() }
                jsonPath("$.docType") { value("sb_45_5") }
                jsonPath("$.scanned") { value(true) }
                jsonPath("$.fields[5].key") { value("income_301") }
            }
        mvc
            .get("/v1/BG/2026/documents/fields/unknown") {
                header("Authorization", bearer())
            }.andExpect { status { isNotFound() } }
    }
}
