package bg.taxfiller.engine.unit

import bg.taxfiller.engine.ObligationFixtures
import bg.taxfiller.engine.rules.DocumentRules
import bg.taxfiller.engine.rules.ObligationChecks
import bg.taxfiller.engine.rules.ObligationPack
import bg.taxfiller.engine.rules.RulePack
import bg.taxfiller.engine.rules.file
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

/** TX03: answers in three values (yes, no, not known) and the checks of `obligations.yaml`. */
class ObligationEvaluatorTest {
    private fun missing(
        key: String,
        answers: Map<String, Any?>,
    ) = ObligationFixtures
        .evaluate(answers)
        .undecided
        .firstOrNull { it.obligation.key == key }
        ?.missing

    @Test
    fun `with no answers nothing applies, nothing is ruled out silently`() {
        val result = ObligationFixtures.evaluate(emptyMap())
        assertThat(result.applies).isEmpty()
        assertThat(result.undecided.map { it.obligation.key }).containsExactlyElementsOf(ObligationFixtures.PACK.obligations.map { it.key })
        assertThat(result.undecided).allSatisfy { assertThat(it.missing).describedAs(it.obligation.key).isNotEmpty() }
    }

    @Test
    fun `an open question is named, one that is not asked counts as no`() {
        assertThat(missing("foreign_assets_report", mapOf("resident" to "yes"))).containsExactly("foreign")
        assertThat(
            missing("foreign_assets_report", mapOf("resident" to "yes", "foreign" to listOf("accounts"))),
        ).containsExactly("foreign_total")
        assertThat(missing("foreign_assets_report", mapOf("resident" to "no"))).isNull()
        assertThat(missing("foreign_assets_report", mapOf("resident" to "yes", "foreign" to listOf("holdings")))).isNull()
    }

    @Test
    fun `one reason settles an obligation whatever is still open`() {
        val result = ObligationFixtures.evaluate(mapOf("resident" to "yes", "work" to listOf("foreign_employer")))
        assertThat(result.applies.map { it.obligation.key }).contains("early_filing_discount", "foreign_employer_registration")
        assertThat(result.applies.first { it.obligation.key == "annual_return" }.reasons).hasSize(1)
    }

    private fun documents(
        answers: Map<String, Any?>,
        key: String = "annual_return",
    ) = ObligationFixtures
        .evaluate(ObligationFixtures.filled(answers))
        .applies
        .first { it.obligation.key == key }
        .documents
        .also { all -> assertThat(all).allMatch { it.certain } }
        .map { it.type }

    @Test
    fun `the documents are those of the answers`() {
        assertThat(documents(mapOf("rent" to listOf("to_people")))).containsExactly("rental_contract")
        assertThat(documents(mapOf("rent" to listOf("to_companies"))))
            .containsExactly("sb_45_5", "smetka_izplateni_sumi", "rental_contract")
        assertThat(documents(mapOf("sold" to listOf("other_investments")))).containsExactly("broker_statement")
        assertThat(documents(mapOf("sold" to listOf("property", "new_vehicle"), "property_exempt" to "yes"))).isEmpty()
        assertThat(documents(mapOf("work" to listOf("sole_trader")), "annual_return_trader")).containsExactly("financial_statements")
        assertThat(
            documents(mapOf("resident" to "no", "bg_income" to listOf("work"), "work" to listOf("employed")), "annual_return_nonresident"),
        ).containsExactly("sb_45_1", "tax_residence_certificate")
    }

    @Test
    fun `a document an open question decides is kept as not certain`() {
        val applied =
            ObligationFixtures.evaluate(
                mapOf(
                    "resident" to "yes",
                    "work" to listOf("employed"),
                    "relief_missed" to "yes",
                    "rent" to emptyList<String>(),
                ),
            )
        val documents =
            applied.applies
                .first { it.obligation.key == "annual_return" }
                .documents
                .associate { it.type to it.certain }
        assertThat(
            documents,
        ).containsEntry("sb_45_1", true).containsEntry("broker_statement", false).containsEntry("foreign_tax_proof", false)
        assertThat(documents).doesNotContainKeys("rental_contract", "smetka_izplateni_sumi")
    }

    @Test
    fun `an optional date left out means no, a required one keeps the question open`() {
        val answers = ObligationFixtures.filled(mapOf("work" to listOf("freelance")))
        assertThat(missing("self_insured_pause", answers)).isNull()
        assertThat(missing("self_insured_registration", answers)).containsExactly("activity_from")
    }

    @Test
    fun `a pack with a name that leads nowhere or a number in a text does not load`() {
        broken("question: loans, any: ['yes']", "question: loans, any: [maybe]", "loans has no answer")
        broken("deadlines: [income_report_art73]", "deadlines: [no_such_rule]", "unknown deadline")
        broken("documents: [bulstat_card]", "documents: [no_such_document]", "unknown document")
        broken(
            "type: rental_contract, when: [{ question: rent, any: [to_people,",
            "type: rental_contract, when: [{ question: rent, any: [cats,",
            "rent has no answer",
        )
        broken("type: loan_agreement, when: [{ question: loans,", "type: loan_agreement, when: [{ question: no_such,", "unknown question")
        broken("      - tax_residence_certificate\n", "      - no_such_document\n", "unknown document")
        broken("alongside: annual_return\n", "alongside: no_such\n", "alongside names an earlier")
        broken("en: 'You own a vehicle.'", "en: 'You own a vehicle of 5000 EUR.'", "obligations.yaml")
    }

    private fun broken(
        from: String,
        to: String,
        message: String,
    ) {
        val yaml = requireNotNull(ObligationPack::class.java.getResource(ObligationFixtures.KEY.file(ObligationPack.FILE))).readText()
        assertThat(yaml).contains(from)
        val pack = ObligationPack.parse(yaml.replaceFirst(from, to))
        val docTypes =
            DocumentRules
                .load(
                    ObligationFixtures.KEY,
                    RulePack.load(ObligationFixtures.KEY),
                ).documents
                .map { it.docType }
                .toSet()
        assertThatThrownBy { ObligationChecks(pack, ObligationFixtures.DEADLINES, docTypes).run() }.hasMessageContaining(message)
    }
}
