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
