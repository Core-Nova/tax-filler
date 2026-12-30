package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.y2026.Cases.codes
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employee
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldNotContain
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

private fun Computation.allowed(key: String) = reliefs.single { it.key == key }.allowed.toPlainString()

private val REPAIR = mapOf("L9" to "yes", "L9E" to "bg", "L9F" to "yes", "L9G" to "yes")
private val CHILDREN = mapOf("S3" to "yes", "L1" to "no", "L2" to "no")
private val MORTGAGE = mapOf("L7" to "yes", "L7A" to "yes", "L7C" to "no", "L7B" to "no")

class ReliefStepsTest {
    @Test
    fun `reduced working capacity is a fixed amount from the parameters`() {
        val c = compute(employee("20000.00", "2000.00", mapOf("L3" to "yes")))
        c.allowed("working_capacity") shouldBe "4049.43"
        c.taxableBase.toPlainString() shouldBe "15950.57"
        // confirmed for 2026 (NRA handbook 2026, fiche II.II.1; L3-18)
        c.verify shouldNotContain "relief.working_capacity.amount"
    }

    @Test
    fun `children relief follows the number of children`() {
        val expected = mapOf("1" to "3067.75", "2" to "6135.50", "3" to "9203.25", "4" to "9203.25")
        expected.forEach { (count, amount) ->
            val c = compute(employee("20000.00", "2000.00", CHILDREN, mapOf("children.count" to count)))
            c.allowed("children") shouldBe amount
        }
    }

    @Test
    fun `no children relief when the other parent claimed it`() {
        val c = compute(employee("20000.00", "2000.00", mapOf("S3" to "yes", "L1" to "yes", "L2" to "no"), mapOf("children.count" to "1")))
        c.reliefs.shouldBeEmpty()
        c.issues.shouldBeEmpty()
    }

    @Test
    fun `an unsure answer about the other parent leaves the relief out and says so`() {
        val c =
            compute(employee("20000.00", "2000.00", mapOf("S3" to "yes", "L1" to "unsure", "L2" to "no"), mapOf("children.count" to "1")))
        c.reliefs.shouldBeEmpty()
        c.issues.single { it.code == "relief_answer_unsure" }.refs shouldBe listOf("answer:L1")
    }

    @Test
    fun `the number of children is asked for when it is not known`() {
        val calc = Cases.calculate(employee("20000.00", "2000.00", CHILDREN))
        calc.computation.reliefs.shouldBeEmpty()
        calc.computation.codes() shouldContain "relief_detail_missing"
        calc.missingDetails.single().key shouldBe "children.count"
    }

    @Test
    fun `a child with a disability gets the amount per child, confirmed for 2026`() {
        val answers = mapOf("S3" to "yes", "L1" to "no", "L2" to "yes")
        val one = compute(employee("20000.00", "2000.00", answers, mapOf("children.count" to "1", "children.disabled_count" to "1")))
        one.reliefs.map { it.key } shouldBe listOf("children", "children_disabled")
        one.allowed("children_disabled") shouldBe "6135.50"
        one.verify shouldNotContain "relief.children_disabled.amount"
        one.codes().shouldBeEmpty()
        val two = compute(employee("30000.00", "2000.00", answers, mapOf("children.count" to "2", "children.disabled_count" to "2")))
        two.allowed("children_disabled") shouldBe "12271.00"
    }

    @Test
    fun `public debts block every relief, not only the children ones`() {
        val answers =
            CHILDREN + REPAIR + mapOf("S4" to "yes", "L3" to "yes", "L4" to "yes", "L5" to "yes", "L6" to "yes") +
                mapOf("L9A" to "no", "L10" to "yes")
        val details =
            mapOf(
                "children.count" to "1",
                "relief.voluntary_pension" to "500.00",
                "relief.voluntary_insurance" to "500.00",
                "relief.donations.low" to "500.00",
                "relief.home_repair" to "500.00",
                "relief.pension_service" to "500.00",
            )
        val c = compute(employee("20000.00", "2000.00", answers, details))
        c.reliefs.shouldBeEmpty()
        c.taxableBase.toPlainString() shouldBe "20000.00"
        c.issues.single { it.code == "relief_blocked_public_debts" }.refs shouldBe listOf("answer:S4")
    }

    @Test
    fun `the blocked list names every relief of the order and the cashless relief`() {
        val blocked = Cases.parameters.get("relief.blocked_by_public_debts").list!!
        blocked.toSet() shouldBe Cases.parameters
            .get("relief.order")
            .list!!
            .toSet() + PublicDebts2026.CASHLESS
    }

    @Test
    fun `being debt free leaves every relief in place`() {
        val answers = CHILDREN + mapOf("S4" to "no", "L3" to "yes")
        val c = compute(employee("20000.00", "2000.00", answers, mapOf("children.count" to "1")))
        c.reliefs.map { it.key } shouldBe listOf("working_capacity", "children")
        c.codes().shouldBeEmpty()
    }

    @Test
    fun `percentage caps are shares of the total base even after earlier reliefs`() {
        val answers = mapOf("L3" to "yes", "L4" to "yes", "L6" to "yes")
        val details = mapOf("relief.voluntary_pension" to "6000.00", "relief.donations.low" to "5000.00")
        val c = compute(employee("40000.00", "4000.00", answers, details))
        c.allowed("working_capacity") shouldBe "4049.43"
        c.allowed("voluntary_pension") shouldBe "4000.00"
        c.allowed("donations") shouldBe "2000.00"
    }

    @Test
    fun `a relief is still cut to what is left of the base`() {
        // base 3000.00: working capacity takes all of it, nothing is left although 10% of the total base is 300.00
        val c = compute(employee("3000.00", "0.00", mapOf("L3" to "yes", "L4" to "yes"), mapOf("relief.voluntary_pension" to "300.00")))
        c.allowed("working_capacity") shouldBe "3000.00"
        c.allowed("voluntary_pension") shouldBe "0.00"
        c.taxableBase.toPlainString() shouldBe "0.00"
    }

    @Test
    fun `not being sure about public debts blocks until it is clear`() {
        val c = compute(employee("20000.00", "2000.00", CHILDREN + mapOf("S4" to "unsure"), mapOf("children.count" to "1")))
        c.reliefs.shouldBeEmpty()
        c.codes() shouldContain "public_debts_unsure"
    }

    @Test
    fun `voluntary pension is capped at a share of the base`() {
        val over = compute(employee("10000.00", "1000.00", mapOf("L4" to "yes"), mapOf("relief.voluntary_pension" to "3000.00")))
        over.allowed("voluntary_pension") shouldBe "1000.00"
        over.reliefs
            .single()
            .claimed
            .toPlainString() shouldBe "3000.00"
        val under = compute(employee("10000.00", "1000.00", mapOf("L4" to "yes"), mapOf("relief.voluntary_pension" to "500.00")))
        under.allowed("voluntary_pension") shouldBe "500.00"
    }

    @Test
    fun `voluntary insurance is capped at a share of the base`() {
        val c = compute(employee("10000.00", "1000.00", mapOf("L5" to "yes"), mapOf("relief.voluntary_insurance" to "2500.00")))
        c.allowed("voluntary_insurance") shouldBe "1000.00"
    }

    @Test
    fun `bought-back pension service has no cap but the base`() {
        val c = compute(employee("10000.00", "1000.00", mapOf("L10" to "yes"), mapOf("relief.pension_service" to "4000.00")))
        c.allowed("pension_service") shouldBe "4000.00"
    }

    @Test
    fun `donations are capped per class and in total`() {
        val details =
            mapOf("relief.donations.low" to "1000.00", "relief.donations.mid" to "2000.00", "relief.donations.high" to "6000.00")
        val c = compute(employee("10000.00", "1000.00", mapOf("L6" to "yes"), details))
        // classes: 500 + 1500 + 5000 = 7000, more than the 65% overall cap of 6500
        c.allowed("donations") shouldBe "6500.00"
        c.reliefs
            .single()
            .claimed
            .toPlainString() shouldBe "9000.00"
    }

    private fun donation(
        id: String,
        recipientClass: String,
        amount: String,
    ) = CaseDocumentItem(id, "donation", "TYPED", mapOf("recipient_class" to recipientClass, "amount" to amount))

    @Test
    fun `donation documents are summed per class before the class caps apply`() {
        // base 10000.00: low cap 500.00, so 300.00 + 400.00 = 700.00 gives 500.00; high 1000.00 + 500.00 stays under 5000.00
        val base = employee("10000.00", "1000.00", mapOf("L6" to "yes"))
        val items =
            base.items +
                listOf(
                    donation("d1", "low", "300.00"),
                    donation("d2", "high", "1000.00"),
                    donation("d3", "low", "400.00"),
                    donation("d4", "high", "500.00"),
                )
        val c = compute(base.copy(items = items))
        c.allowed("donations") shouldBe "2000.00"
        c.reliefs
            .single()
            .claimed
            .toPlainString() shouldBe "2200.00"
        c.reliefs.single().refs shouldContain "item:d1"
    }

    @Test
    fun `removing one donation document changes the result`() {
        val base = employee("10000.00", "1000.00", mapOf("L6" to "yes"))
        val both = base.copy(items = base.items + listOf(donation("d1", "low", "300.00"), donation("d2", "high", "1000.00")))
        compute(both).allowed("donations") shouldBe "1300.00"
        compute(both.copy(items = both.items.filter { it.id != "d2" })).allowed("donations") shouldBe "300.00"
    }

    @Test
    fun `donation documents win over the old per-class totals`() {
        val base = employee("10000.00", "1000.00", mapOf("L6" to "yes"), mapOf("relief.donations.high" to "4000.00"))
        val c = compute(base.copy(items = base.items + donation("d1", "mid", "200.00")))
        c.allowed("donations") shouldBe "200.00"
    }

    @Test
    fun `a donation with an unknown class is not counted and is reported`() {
        val base = employee("10000.00", "1000.00", mapOf("L6" to "yes"))
        val c = compute(base.copy(items = base.items + donation("d1", "huge", "200.00")))
        c.reliefs.shouldBeEmpty()
        c.codes() shouldContain "item_field_missing"
    }

    @Test
    fun `mortgage interest counts in full for a principal within the limit`() {
        val details = mapOf("relief.mortgage.interest" to "1500.00", "relief.mortgage.principal" to "40000.00")
        val c = compute(employee("20000.00", "2000.00", MORTGAGE, details))
        c.allowed("mortgage_interest") shouldBe "1500.00"
    }

    @Test
    fun `mortgage interest is cut in proportion above the principal limit`() {
        val details = mapOf("relief.mortgage.interest" to "2000.00", "relief.mortgage.principal" to "102258.38")
        val c = compute(employee("20000.00", "2000.00", MORTGAGE, details))
        c.allowed("mortgage_interest") shouldBe "1000.00"
        c.verify shouldNotContain "relief.mortgage.principal_cap"
    }

    @Test
    fun `mortgage relief needs the family condition and warns when unsure`() {
        val details = mapOf("relief.mortgage.interest" to "1500.00", "relief.mortgage.principal" to "40000.00")
        val no = compute(employee("20000.00", "2000.00", mapOf("L7" to "yes", "L7A" to "no"), details))
        no.reliefs.shouldBeEmpty()
        val unsure = compute(employee("20000.00", "2000.00", mapOf("L7" to "yes", "L7A" to "unsure"), details))
        unsure.reliefs.shouldBeEmpty()
        unsure.issues.single { it.code == "relief_answer_unsure" }.refs shouldBe listOf("answer:L7A")
    }

    @Test
    fun `mortgage relief is left out when the spouse claims it, since article 22a gives it to one spouse and never splits it`() {
        val details = mapOf("relief.mortgage.interest" to "1500.00", "relief.mortgage.principal" to "40000.00")
        val spouse = compute(employee("20000.00", "2000.00", MORTGAGE + mapOf("L7B" to "yes"), details))
        spouse.reliefs.shouldBeEmpty()
        spouse.taxableBase.toPlainString() shouldBe "20000.00"
        spouse.issues.single { it.code == "relief_spouse_claims" }.refs shouldBe listOf("answer:L7B")
        val unsure = compute(employee("20000.00", "2000.00", MORTGAGE + mapOf("L7B" to "unsure"), details))
        unsure.reliefs.shouldBeEmpty()
        unsure.issues.single { it.code == "relief_answer_unsure" }.refs shouldBe listOf("answer:L7B")
    }

    @Test
    fun `a missing spouse answer is an error and the mortgage relief waits`() {
        val details = mapOf("relief.mortgage.interest" to "1500.00", "relief.mortgage.principal" to "40000.00")
        val c = compute(employee("20000.00", "2000.00", mapOf("L7" to "yes", "L7A" to "yes", "L7C" to "no"), details))
        c.reliefs.shouldBeEmpty()
        c.issues.single { it.code == "answer_missing" }.refs shouldBe listOf("answer:L7B")
        // with the spouse leaving it: 20000.00 - 1500.00 = 18500.00
        compute(employee("20000.00", "2000.00", MORTGAGE, details)).taxableBase.toPlainString() shouldBe "18500.00"
    }

    @Test
    fun `no young-family relief when anyone in the family owns another home, since article 22a needs the family's only home`() {
        val details = mapOf("relief.mortgage.interest" to "1500.00", "relief.mortgage.principal" to "40000.00")
        val other = compute(employee("20000.00", "2000.00", MORTGAGE + mapOf("L7C" to "yes"), details))
        other.reliefs.shouldBeEmpty()
        other.taxableBase.toPlainString() shouldBe "20000.00"
        other.issues.single { it.code == "relief_other_home" }.refs shouldBe listOf("answer:L7C")
        val unsure = compute(employee("20000.00", "2000.00", MORTGAGE + mapOf("L7C" to "unsure"), details))
        unsure.reliefs.shouldBeEmpty()
        unsure.issues.single { it.code == "relief_answer_unsure" }.refs shouldBe listOf("answer:L7C")
    }

    @Test
    fun `a missing only-home answer is an error, and every family condition not met is reported at once`() {
        val details = mapOf("relief.mortgage.interest" to "1500.00", "relief.mortgage.principal" to "40000.00")
        val missing = compute(employee("20000.00", "2000.00", MORTGAGE - "L7C", details))
        missing.reliefs.shouldBeEmpty()
        missing.issues.single { it.code == "answer_missing" }.refs shouldBe listOf("answer:L7C")
        val both = compute(employee("20000.00", "2000.00", MORTGAGE + mapOf("L7C" to "yes", "L7B" to "yes"), details))
        both.codes() shouldContain "relief_other_home"
        both.codes() shouldContain "relief_spouse_claims"
    }

    @Test
    fun `the only-home answer is among the refs of the young-family relief`() {
        val details = mapOf("relief.mortgage.interest" to "1500.00", "relief.mortgage.principal" to "40000.00")
        val c = compute(employee("20000.00", "2000.00", MORTGAGE, details))
        c.reliefs.single().refs shouldContain "answer:L7C"
    }

    @Test
    fun `home repair labour is capped`() {
        val c = compute(employee("20000.00", "2000.00", REPAIR + mapOf("L9A" to "no"), mapOf("relief.home_repair" to "3000.00")))
        c.allowed("home_repair") shouldBe "1022.58"
        c.codes().shouldBeEmpty()
    }

    @Test
    fun `a co-owner who does not share the cap with another claimant gets all of it`() {
        val answers = REPAIR + mapOf("L9A" to "yes", "L9B" to "no")
        val c = compute(employee("20000.00", "2000.00", answers, mapOf("relief.home_repair" to "3000.00")))
        c.allowed("home_repair") shouldBe "1022.58"
    }

    @Test
    fun `a co-owner who shares the cap takes only the named part, never above the cap`() {
        val answers = REPAIR + mapOf("L9A" to "yes", "L9B" to "yes")
        val details = mapOf("relief.home_repair" to "3000.00")
        compute(employee("20000.00", "2000.00", answers + mapOf("L9C" to "300.00"), details)).allowed("home_repair") shouldBe "300.00"
        compute(employee("20000.00", "2000.00", answers + mapOf("L9C" to "5000.00"), details)).allowed("home_repair") shouldBe "1022.58"
        // what was paid is still the limit
        val small = mapOf("relief.home_repair" to "100.00")
        compute(employee("20000.00", "2000.00", answers + mapOf("L9C" to "300.00"), small)).allowed("home_repair") shouldBe "100.00"
    }

    @Test
    fun `a shared cap without the person's part is an error and the relief is left out`() {
        val answers = REPAIR + mapOf("L9A" to "yes", "L9B" to "yes")
        val c = compute(employee("20000.00", "2000.00", answers, mapOf("relief.home_repair" to "3000.00")))
        c.reliefs.shouldBeEmpty()
        c.issues.single { it.code == "answer_missing" }.refs shouldBe listOf("answer:L9C")
    }

    @Test
    fun `a missing co-ownership answer is an error and the relief is left out`() {
        val c = compute(employee("20000.00", "2000.00", REPAIR, mapOf("relief.home_repair" to "300.00")))
        c.reliefs.shouldBeEmpty()
        c.issues.single { it.code == "answer_missing" }.refs shouldBe listOf("answer:L9A")
    }

    @Test
    fun `each condition of article 22e that is not met leaves the relief out with a warning naming its answer`() {
        val cases =
            listOf(
                Triple("L9E", "other", "relief_contractor_condition"),
                Triple("L9E", "unsure", "relief_contractor_condition"),
                Triple("L9F", "no", "relief_home_business_condition"),
                Triple("L9F", "unsure", "relief_home_business_condition"),
                Triple("L9G", "no", "relief_contractor_condition"),
                Triple("L9G", "unsure", "relief_contractor_condition"),
            )
        cases.forEach { (key, answer, code) ->
            val answers = REPAIR + mapOf("L9A" to "no", key to answer)
            val c = compute(employee("20000.00", "2000.00", answers, mapOf("relief.home_repair" to "500.00")))
            c.reliefs.shouldBeEmpty()
            c.issues.single { it.code == code }.refs shouldBe listOf("answer:$key")
        }
    }

    @Test
    fun `work by a person or a firm from another EU or EEA state counts`() {
        val eu = REPAIR + mapOf("L9A" to "no", "L9E" to "eu_eea")
        compute(employee("20000.00", "2000.00", eu, mapOf("relief.home_repair" to "500.00"))).allowed("home_repair") shouldBe "500.00"
    }

    @Test
    fun `every condition that is not met is reported at once`() {
        val answers = REPAIR + mapOf("L9A" to "no", "L9E" to "other", "L9F" to "no", "L9G" to "no")
        val c = compute(employee("20000.00", "2000.00", answers, mapOf("relief.home_repair" to "500.00")))
        c.issues.filter { it.code == "relief_contractor_condition" }.flatMap { it.refs } shouldBe listOf("answer:L9E", "answer:L9G")
        c.issues.single { it.code == "relief_home_business_condition" }.refs shouldBe listOf("answer:L9F")
    }

    @Test
    fun `a missing condition answer is an error and the relief is left out`() {
        val answers = mapOf("L9" to "yes", "L9A" to "no", "L9E" to "bg", "L9F" to "yes")
        val c = compute(employee("20000.00", "2000.00", answers, mapOf("relief.home_repair" to "500.00")))
        c.reliefs.shouldBeEmpty()
        c.issues.single { it.code == "answer_missing" }.refs shouldBe listOf("answer:L9G")
    }

    @Test
    fun `the old contractor answer L9D is no longer read`() {
        val answers = REPAIR + mapOf("L9A" to "no", "L9D" to "no")
        val c = compute(employee("20000.00", "2000.00", answers, mapOf("relief.home_repair" to "500.00")))
        c.allowed("home_repair") shouldBe "500.00"
        c.codes().shouldBeEmpty()
    }

    private fun repairInvoice(
        id: String,
        labour: String,
        total: String? = null,
    ) = CaseDocumentItem(
        id,
        "home_repair_invoice",
        "TYPED",
        mapOf("issuer_eik" to "999999999", "document_number" to "N-$id", "document_date" to "2026-04-01", "labour_amount" to labour) +
            (total?.let { mapOf("total_amount" to it) } ?: emptyMap()),
    )

    @Test
    fun `labour documents are summed, win over the detail and are listed for Part VIII`() {
        val base = employee("20000.00", "2000.00", REPAIR + mapOf("L9A" to "no"), mapOf("relief.home_repair" to "9000.00"))
        val c = compute(base.copy(items = base.items + repairInvoice("r1", "400.00", "700.00") + repairInvoice("r2", "250.00")))
        c.allowed("home_repair") shouldBe "650.00"
        val relief = c.reliefs.single()
        relief.claimed.toPlainString() shouldBe "650.00"
        relief.refs shouldContain "item:r1"
        relief.documents.map { it.amount.toPlainString() } shouldBe listOf("700.00", "250.00")
        relief.documents.first().number shouldBe "N-r1"
        relief.documents.first().issuerEik shouldBe "999999999"
        c.formRows.filter { it.code.startsWith("app10.VIII.document") }.map { it.code to it.value.toPlainString() } shouldBe
            listOf("app10.VIII.document[1].amount" to "700.00", "app10.VIII.document[2].amount" to "250.00")
    }

    @Test
    fun `labour documents above the cap are cut to it`() {
        val base = employee("20000.00", "2000.00", REPAIR + mapOf("L9A" to "no"))
        val c = compute(base.copy(items = base.items + repairInvoice("r1", "900.00") + repairInvoice("r2", "900.00")))
        c.allowed("home_repair") shouldBe "1022.58"
    }

    @Test
    fun `a document total below its labour is flagged and the labour is shown`() {
        val base = employee("20000.00", "2000.00", REPAIR + mapOf("L9A" to "no"))
        val c = compute(base.copy(items = base.items + repairInvoice("r1", "400.00", "300.00")))
        c.allowed("home_repair") shouldBe "400.00"
        c.reliefs
            .single()
            .documents
            .single()
            .amount
            .toPlainString() shouldBe "400.00"
        c.issues.single { it.code == "relief_document_part_above_total" }.refs shouldBe listOf("item:r1")
    }

    @Test
    fun `a labour document without its amount is reported and the relief waits`() {
        val base = employee("20000.00", "2000.00", REPAIR + mapOf("L9A" to "no"))
        val item = CaseDocumentItem("r1", "home_repair_invoice", "TYPED", mapOf("document_number" to "1"))
        val calc = Cases.calculate(base.copy(items = base.items + item))
        calc.computation.reliefs.shouldBeEmpty()
        calc.computation.codes() shouldContain "item_field_missing"
        calc.missingDetails.single().key shouldBe "home_repair_invoice.labour_amount"
    }

    @Test
    fun `home repair with neither a document nor the detail waits for the document`() {
        val calc = Cases.calculate(employee("20000.00", "2000.00", REPAIR + mapOf("L9A" to "no")))
        calc.computation.reliefs.shouldBeEmpty()
        calc.computation.issues
            .single { it.code == "relief_detail_missing" }
            .refs shouldBe listOf("answer:L9")
    }

    private fun bankCertificate(
        id: String,
        onLimit: String,
        total: String? = null,
    ) = CaseDocumentItem(
        id,
        "mortgage_bank_certificate",
        "TYPED",
        mapOf("bank_name" to "Bank", "contract_date" to "2024-02-01", "interest_on_limit" to onLimit) +
            (total?.let { mapOf("interest_total" to it) } ?: emptyMap()),
    )

    @Test
    fun `the interest on the first part from the bank certificate is the mortgage relief, the details are not read`() {
        val details = mapOf("relief.mortgage.interest" to "5000.00", "relief.mortgage.principal" to "40000.00")
        val base = employee("20000.00", "2000.00", MORTGAGE, details)
        val c = compute(base.copy(items = base.items + bankCertificate("b1", "1100.00", "1600.00")))
        c.allowed("mortgage_interest") shouldBe "1100.00"
        c.reliefs
            .single()
            .claimed
            .toPlainString() shouldBe "1600.00"
        c.reliefs.single().refs shouldContain "item:b1"
        c.verify.contains("relief.mortgage.principal_cap") shouldBe false
        c.formRows
            .single { it.code == "app10.V.certificate[1].interest" }
            .value
            .toPlainString() shouldBe "1100.00"
    }

    @Test
    fun `two bank certificates add up`() {
        val base = employee("20000.00", "2000.00", MORTGAGE)
        val c = compute(base.copy(items = base.items + bankCertificate("b1", "700.00") + bankCertificate("b2", "300.00")))
        c.allowed("mortgage_interest") shouldBe "1000.00"
    }

    @Test
    fun `a bank certificate without the interest is reported and the relief waits`() {
        val base = employee("20000.00", "2000.00", MORTGAGE)
        val item = CaseDocumentItem("b1", "mortgage_bank_certificate", "TYPED", mapOf("bank_name" to "Bank"))
        val calc = Cases.calculate(base.copy(items = base.items + item))
        calc.computation.reliefs.shouldBeEmpty()
        calc.missingDetails.single().key shouldBe "mortgage_bank_certificate.interest_on_limit"
    }

    @Test
    fun `proof of tax paid abroad is kept and flagged as not computed`() {
        val base = employee("20000.00", "2000.00")
        val item =
            CaseDocumentItem(
                "f1",
                "foreign_tax_proof",
                "TYPED",
                mapOf(
                    "country" to "DE",
                    "income_amount" to "1000.00",
                    "tax_paid" to "150.00",
                ),
            )
        val c = compute(base.copy(items = base.items + item))
        c.issues.single { it.code == "foreign_tax_not_computed" }.refs shouldBe listOf("item:f1")
        c.tax.withheld.toPlainString() shouldBe "2000.00"
    }

    @Test
    fun `a relief with no amount is not applied and asks for it`() {
        val calc = Cases.calculate(employee("20000.00", "2000.00", mapOf("L4" to "yes")))
        calc.computation.reliefs.shouldBeEmpty()
        calc.computation.codes() shouldContain "relief_detail_missing"
        calc.missingDetails.single().key shouldBe "relief.voluntary_pension"
    }

    @Test
    fun `the running base never goes below zero and what is unused is lost`() {
        val details = mapOf("relief.pension_service" to "20000.00")
        val answers = CHILDREN + mapOf("L10" to "yes")
        val c = compute(employee("10000.00", "800.00", answers, details + mapOf("children.count" to "1")))
        c.allowed("pension_service") shouldBe "10000.00"
        c.allowed("children") shouldBe "0.00"
        c.taxableBase.toPlainString() shouldBe "0.00"
        c.tax.due.toPlainString() shouldBe "0.00"
    }

    @Test
    fun `the order of the five reliefs of article 21 is fixed and the rest follows, still provisional`() {
        val order = Cases.parameters.get("relief.order")
        order.list!!.take(6) shouldBe
            listOf("working_capacity", "voluntary_pension", "voluntary_insurance", "pension_service", "children", "children_disabled")
        order.list!!.drop(6) shouldBe listOf("donations", "mortgage_interest", "home_repair")
        order.provisional shouldBe true
    }

    @Test
    fun `when the base runs out the children relief comes before donations`() {
        // base 6000.00: children (2) would take 6135.50 and are cut to 6000.00; donations (cap 900.00) get nothing
        val answers = CHILDREN + mapOf("L6" to "yes")
        val details = mapOf("children.count" to "2", "relief.donations.mid" to "2000.00")
        val c = compute(employee("6000.00", "612.40", answers, details))
        c.allowed("children") shouldBe "6000.00"
        c.allowed("donations") shouldBe "0.00"
        c.totalReliefs.toPlainString() shouldBe "6000.00"
        c.taxableBase.toPlainString() shouldBe "0.00"
    }

    @Test
    fun `the order of the reliefs comes from the parameters`() {
        val answers = mapOf("L4" to "yes", "L10" to "yes")
        val details = mapOf("relief.voluntary_pension" to "3000.00", "relief.pension_service" to "20000.00")
        val input = employee("10000.00", "1000.00", answers, details)
        compute(input).allowed("voluntary_pension") shouldBe "1000.00"
        val reversed =
            Cases.parameters.copy(
                parameters =
                    Cases.parameters.parameters.map {
                        if (it.key == "relief.order") it.copy(list = it.list!!.reversed()) else it
                    },
            )
        val other = Calculator2026(reversed, Cases.facts, Cases.messages, Cases.form)
        val c = other.calculate(input).computation
        // pension service now runs first and takes the whole base
        c.allowed("pension_service") shouldBe "10000.00"
        c.allowed("voluntary_pension") shouldBe "0.00"
    }

    @Test
    fun `relief the employer applied is part of the same relief, never a second one`() {
        val item = Cases.employer("e1", "18000.00", "1500.00", "main_employer" to "true", "relief_children" to "3000.00")
        val a = Cases.answers(listOf("employed"), "E1" to "1", "S3" to "yes", "L1" to "no", "L2" to "no")
        val c = compute(Cases.input(a, listOf(item), mapOf("children.count" to "1")))
        c.reliefs.map { it.key } shouldBe listOf("children")
        val children = c.reliefs.single()
        children.allowed.toPlainString() shouldBe "3067.75"
        children.alreadyApplied.toPlainString() shouldBe "3000.00"
        // the base falls by the full relief once: 18000.00 - 3067.75
        c.taxableBase.toPlainString() shouldBe "14932.25"
    }

    @Test
    fun `the employer's relief of one type does not absorb the person's relief of another type`() {
        val item = Cases.employer("e1", "18000.00", "1500.00", "main_employer" to "true", "relief_children" to "3067.75")
        val a = Cases.answers(listOf("employed"), "E1" to "1", "L3" to "yes")
        val c = compute(Cases.input(a, listOf(item)))
        // children 3067.75 from the employer and working capacity 4049.43 from the return: both, in full
        c.allowed("children") shouldBe "3067.75"
        c.allowed("working_capacity") shouldBe "4049.43"
        c.taxableBase.toPlainString() shouldBe "10882.82"
    }

    @Test
    fun `an employer relief above the cap of the return is cut to it and flagged`() {
        val item = Cases.employer("e1", "18000.00", "1500.00", "main_employer" to "true", "relief_children" to "6135.50")
        val a = Cases.answers(listOf("employed"), "E1" to "1", "S3" to "yes", "L1" to "no", "L2" to "no")
        val c = compute(Cases.input(a, listOf(item), mapOf("children.count" to "1")))
        c.allowed("children") shouldBe "3067.75"
        c.reliefs
            .single()
            .alreadyApplied
            .toPlainString() shouldBe "3067.75"
        c.issues.map { it.code } shouldContain "employer_relief_above_allowed"
    }

    @Test
    fun `employer reliefs of two certificates add up per type`() {
        val a = Cases.employer("e1", "9000.00", "700.00", "relief_voluntary_pension" to "300.00")
        val b = Cases.employer("e2", "9000.00", "700.00", "relief_voluntary_pension" to "200.00")
        val c = compute(Cases.input(Cases.answers(listOf("employed"), "E1" to "2"), listOf(a, b)))
        c.allowed("voluntary_pension") shouldBe "500.00"
        c.reliefs.single().refs shouldBe listOf("item:e1", "item:e2")
    }

    @Test
    fun `an invalid relief amount is refused as invalid and is not also reported as missing`() {
        for ((answer, detail) in listOf("L4" to "relief.voluntary_pension", "L5" to "relief.voluntary_insurance")) {
            for (bad in listOf("-100.00", "abc")) {
                val c = compute(employee("10000.00", "1000.00", mapOf(answer to "yes"), mapOf(detail to bad)))
                c.codes().filter { it == "invalid_amount" || it == "relief_detail_missing" } shouldBe listOf("invalid_amount")
                c.reliefs.shouldBeEmpty()
            }
            val absent = compute(employee("10000.00", "1000.00", mapOf(answer to "yes")))
            absent.codes() shouldContain "relief_detail_missing"
        }
    }
}
