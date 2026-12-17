package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CaseDocumentItem
import bg.taxfiller.jurisdictions.bg.model.Computation
import bg.taxfiller.jurisdictions.bg.y2026.Cases.answers
import bg.taxfiller.jurisdictions.bg.y2026.Cases.certificate
import bg.taxfiller.jurisdictions.bg.y2026.Cases.compute
import bg.taxfiller.jurisdictions.bg.y2026.Cases.employer
import bg.taxfiller.jurisdictions.bg.y2026.Cases.input
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.util.Random

/** Randomised checks with a fixed seed, so a failure repeats. Amounts are whole euros, always even, so halves stay exact. */
class PropertyTest {
    private val rounds = 300

    private fun euros(
        rnd: Random,
        maxHalf: Int,
    ): String = "${(rnd.nextInt(maxHalf) + 1) * 2}.00"

    private fun randomCase(
        rnd: Random,
        reliefs: Boolean,
    ): CalculationInput {
        val employed = rnd.nextBoolean()
        val rent = rnd.nextBoolean() || !employed
        val s1 = listOfNotNull("employed".takeIf { employed }, "rent".takeIf { rent })
        val extra = mutableListOf<Pair<String, Any?>>()
        val items = mutableListOf<CaseDocumentItem>()
        if (employed) {
            extra += "E1" to "1"
            val taxable = euros(rnd, 50000)
            items += employer("e1", taxable, "${rnd.nextInt(4000)}.00")
        }
        if (rent) extra += listOf("R1" to "1", "R2" to "individual", "R3" to euros(rnd, 30000), "R4" to "none", "R5" to "no")
        val details = mutableMapOf<String, String?>()
        if (reliefs) {
            extra += listOf("L3" to "yes", "L4" to "yes", "L5" to "yes", "L9" to "yes", "L10" to "yes", "L8" to "yes")
            extra += listOf("L9A" to "no", "L9E" to "bg", "L9F" to "yes", "L9G" to "yes")
            details += mapOf("relief.voluntary_pension" to euros(rnd, 3000), "relief.voluntary_insurance" to euros(rnd, 3000))
            details += mapOf("relief.home_repair" to euros(rnd, 2000), "relief.pension_service" to euros(rnd, 3000))
        }
        return input(answers(s1, *extra.toTypedArray()), items, details)
    }

    @Test
    fun `tax is never negative, the base never goes below zero and credits never exceed the tax`() {
        val rnd = Random(2026)
        repeat(rounds) {
            val c = compute(randomCase(rnd, reliefs = rnd.nextBoolean()))
            (c.tax.due.signum() >= 0) shouldBe true
            (c.taxableBase.signum() >= 0) shouldBe true
            (c.tax.credits <= c.tax.due) shouldBe true
            c.reliefs.all { it.allowed.signum() >= 0 } shouldBe true
        }
    }

    @Test
    fun `adding reliefs never raises the tax`() {
        val rnd = Random(77)
        repeat(rounds) {
            val seed = rnd.nextLong()
            val without = compute(randomCase(Random(seed), reliefs = false))
            val with = compute(randomCase(Random(seed), reliefs = true))
            (with.tax.due <= without.tax.due) shouldBe true
            (with.taxableBase <= without.taxableBase) shouldBe true
            (with.tax.result <= without.tax.result) shouldBe true
        }
    }

    @Test
    fun `splitting an income item into two equal items changes nothing`() {
        val rnd = Random(5)
        repeat(rounds) {
            val gross = (rnd.nextInt(40000) + 1) * 4
            val withheld = (rnd.nextInt(1000) + 1) * 2
            val whole = freelance(listOf(certificate("c1", "$gross.00", "$withheld.00")))
            val half =
                listOf(
                    certificate("c1", "${gross / 2}.00", "${withheld / 2}.00"),
                    certificate("c2", "${gross / 2}.00", "${withheld / 2}.00"),
                )
            same(compute(whole), compute(freelance(half)))

            val employed = employed(listOf(employer("e1", "$gross.00", "$withheld.00")))
            val twoEmployers =
                employed(
                    listOf(
                        employer("e1", "${gross / 2}.00", "${withheld / 2}.00"),
                        employer("e2", "${gross / 2}.00", "${withheld / 2}.00"),
                    ),
                )
            same(compute(employed), compute(twoEmployers))
        }
    }

    @Test
    fun `a relief the employer applied within the cap is never applied twice`() {
        val rnd = Random(45)
        val kids = arrayOf<Pair<String, Any?>>("E1" to "1", "S3" to "yes", "L1" to "no", "L2" to "no")
        repeat(rounds) {
            val taxable = euros(rnd, 30000)
            val used = "${rnd.nextInt(3067)}.${rnd.nextInt(10)}0"
            val plain = employer("e1", taxable, "500.00")
            val reconciled = employer("e1", taxable, "500.00", "main_employer" to "true", "relief_children" to used)
            val details = mapOf("children.count" to "1")
            val without = compute(input(answers(listOf("employed"), *kids), listOf(plain), details))
            val with = compute(input(answers(listOf("employed"), *kids), listOf(reconciled), details))
            with.taxableBase shouldBe without.taxableBase
            with.totalReliefs shouldBe without.totalReliefs
            with.reliefs.all { it.alreadyApplied <= it.allowed } shouldBe true
        }
    }

    @Test
    fun `contributions on a certificate lower the base by exactly them`() {
        val rnd = Random(46)
        repeat(rounds) {
            val gross = (rnd.nextInt(40000) + 1000) * 2
            val contributions = rnd.nextInt(gross / 10) * 2
            val c = compute(employed(listOf(employer("e1", "$gross.00", "0.00", "contributions_withheld" to "$contributions.00"))))
            c.totalBase shouldBe BigDecimal("${gross - contributions}.00")
        }
    }

    @Test
    fun `splitting a sale into two lots of the same security changes nothing`() {
        val rnd = Random(11)
        repeat(rounds) {
            val proceeds = (rnd.nextInt(40000) + 1) * 4
            val cost = (rnd.nextInt(40000) + 1) * 4
            val exempt = rnd.nextInt(3) == 0
            val flag = if (exempt) arrayOf("regulated_market" to "true") else emptyArray()
            val whole = shares(listOf(lot("l1", "$proceeds.00", "$cost.00", *flag)))
            val halves =
                listOf(
                    lot("l1", "${proceeds / 2}.00", "${cost / 2}.00", *flag),
                    lot("l2", "${proceeds / 2}.00", "${cost / 2}.00", *flag),
                )
            same(compute(whole), compute(shares(halves)))
            compute(whole).transfers.sumOf { it.gain } shouldBe compute(shares(halves)).transfers.sumOf { it.gain }
        }
    }

    private fun lot(
        id: String,
        proceeds: String,
        cost: String,
        vararg more: Pair<String, String>,
    ) = CaseDocumentItem(id, "broker_statement", "TYPED", mapOf("proceeds" to proceeds, "cost" to cost) + more)

    private fun shares(items: List<CaseDocumentItem>) = input(answers(listOf("sale"), "P1" to listOf("securities")), items)

    private fun freelance(items: List<CaseDocumentItem>) =
        input(
            answers(listOf("freelance"), "F1" to "civil", "F2" to listOf("companies"), "F3" to "no", "F4" to "withheld", "L3" to "yes"),
            items,
        )

    private fun employed(items: List<CaseDocumentItem>) =
        input(
            answers(listOf("employed"), "E1" to "1", "L4" to "yes"),
            items,
            mapOf(
                "relief.voluntary_pension" to "500.00",
            ),
        )

    private fun same(
        a: Computation,
        b: Computation,
    ) {
        a.totalBase shouldBe b.totalBase
        a.taxableBase shouldBe b.taxableBase
        a.tax shouldBe b.tax
        a.reliefs.map { it.allowed } shouldBe b.reliefs.map { it.allowed }
    }

    @Test
    fun `money is a string with two decimals in the pack currency`() {
        val mapper = ObjectMapper().registerKotlinModule()
        val money = Regex("^-?[0-9]+\\.[0-9]{2}$")
        val rnd = Random(9)
        repeat(50) {
            val c = compute(randomCase(rnd, reliefs = true))
            c.currency shouldBe Cases.facts.currency
            val json = mapper.valueToTree<JsonNode>(c)
            val fields =
                listOf(
                    "/totalBase",
                    "/taxableBase",
                    "/tax/due",
                    "/tax/withheld",
                    "/tax/advancePaid",
                    "/tax/credits",
                    "/tax/result",
                    "/tax/discount/amount",
                )
            (
                fields +
                    (0 until json["incomes"].size()).flatMap { i ->
                        listOf("gross", "taxable", "taxWithheld").map { "/incomes/$i/$it" }
                    }
            ).forEach {
                json.at(it).isTextual shouldBe true
                money.matches(json.at(it).asText()) shouldBe true
            }
            BigDecimal(json.at("/tax/result").asText()).scale() shouldBe 2
        }
    }
}
