package bg.taxfiller.filing.unit

import bg.taxfiller.filing.model.ChildDetails
import bg.taxfiller.filing.model.CountryRules
import bg.taxfiller.filing.model.DetailsInput
import bg.taxfiller.filing.model.DisabilityDecision
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.HomeAddress
import bg.taxfiller.filing.model.Identifiers
import bg.taxfiller.filing.model.OtherParent
import bg.taxfiller.filing.model.SpouseDetails
import bg.taxfiller.filing.service.DetailsMaps
import bg.taxfiller.filing.service.DetailsNormaliser
import bg.taxfiller.filing.service.DetailsValidator
import bg.taxfiller.filing.service.FieldValidationException
import bg.taxfiller.jurisdiction.DetailField
import bg.taxfiller.jurisdiction.DetailFieldType
import bg.taxfiller.jurisdiction.DetailsSchema
import bg.taxfiller.jurisdiction.FieldProblem
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** How "Your details" are checked by the country's rules (a stand-in here) and put in the form that is stored. */
class DetailsRulesTest {
    private val schema =
        DetailsSchema(
            1,
            listOf(
                DetailField(
                    "details",
                    DetailFieldType.GROUP,
                    fields =
                        listOf(
                            DetailField("children.count", DetailFieldType.COUNT),
                            DetailField("children.disabled_count", DetailFieldType.COUNT),
                            DetailField("health.paid", DetailFieldType.MONEY),
                            DetailField("note", DetailFieldType.TEXT),
                        ),
                ),
            ),
        )
    private val ids = ToyIdentifiers()
    private val normaliser = DetailsNormaliser(schema, ids)
    private val blank = DetailsInput(null, null, null, null, null, null, null, null, emptyMap())
    private val jurisdiction = EngineJurisdiction("BG", 2026)

    @Test
    fun `texts are trimmed and blank ones dropped`() {
        val d = normaliser.normalise(blank.copy(firstName = "  Ana ", middleName = "   ", address = "", email = " a@example.test "))
        d.firstName shouldBe "Ana"
        d.middleName shouldBe null
        d.address shouldBe null
        d.email shouldBe "a@example.test"
    }

    @Test
    fun `identifiers are normalised by the scheme and kept as typed when they fit none`() {
        val d = normaliser.normalise(blank.copy(egn = "1234 567 890", iban = "not an iban"))
        d.egn shouldBe "1234567890"
        d.iban shouldBe "not an iban"
    }

    @Test
    fun `computation inputs follow their type, unknown keys and blanks are dropped`() {
        val d =
            normaliser.normalise(
                blank.copy(
                    details =
                        mapOf(
                            "health.paid" to " 12.5 ",
                            "children.count" to 2,
                            "note" to " x ",
                            "stray" to "y",
                            "empty" to "  ",
                        ),
                ),
            )
        d.details shouldBe mapOf("health.paid" to "12.50", "children.count" to "2", "note" to "x")
    }

    @Test
    fun `listed children set the counts the engine reads`() {
        val children = listOf(ChildDetails(firstName = "A", disabled = true), ChildDetails(firstName = "B"), ChildDetails(firstName = "C"))
        val d = normaliser.normalise(blank.copy(details = mapOf("children.count" to "9"), children = children))
        d.details["children.count"] shouldBe "3"
        d.details["children.disabled_count"] shouldBe "1"
        d.children.size shouldBe 3
    }

    @Test
    fun `without children the stated counts stay as given`() {
        normaliser.normalise(blank.copy(details = mapOf("children.count" to "1"))).details["children.count"] shouldBe "1"
    }

    @Test
    fun `groups with nothing in them are dropped and the others normalised`() {
        val d =
            normaliser.normalise(
                blank.copy(
                    spouse = SpouseDetails(firstName = "  "),
                    repairedHome = HomeAddress(street = " "),
                    children =
                        listOf(
                            ChildDetails(
                                personalId = "123 456 789 0",
                                birthDate = " 2020-02-29 ",
                                disabilityDecision = DisabilityDecision(number = " ", date = null, validUntil = null),
                                otherParent = OtherParent(firstName = " ", personalId = "x y"),
                            ),
                        ),
                ),
            )
        d.spouse shouldBe null
        d.repairedHome shouldBe null
        val child = d.children.single()
        child.personalId shouldBe "1234567890"
        child.birthDate shouldBe "2020-02-29"
        child.disabilityDecision shouldBe null
        child.otherParent shouldBe OtherParent(personalId = "x y")
        d.isEmpty shouldBe false
    }

    @Test
    fun `a spouse with a name is kept`() {
        normaliser.normalise(blank.copy(spouse = SpouseDetails(" Bo ", null, null, "1234567890", "both"))).spouse shouldBe
            SpouseDetails("Bo", null, null, "1234567890", "both")
    }

    @Test
    fun `nothing given is empty details`() {
        normaliser.normalise(blank).isEmpty shouldBe true
    }

    @Test
    fun `the maps the adapter reads leave out what was not given`() {
        val map = DetailsMaps.of(blank.copy(firstName = "Ana", children = listOf(ChildDetails(personalId = "1", disabled = true))))
        map.keys shouldBe setOf("firstName", "details", "children")
        @Suppress("UNCHECKED_CAST")
        val child = (map["children"] as List<Map<String, Any?>>).single()
        child shouldBe mapOf("personalId" to "1", "disabled" to true)
    }

    private fun rules(problems: List<FieldProblem>) =
        object : CountryRules {
            override fun schema(jurisdiction: EngineJurisdiction) = schema

            override fun detailsProblems(
                jurisdiction: EngineJurisdiction,
                details: Map<String, Any?>,
            ) = problems

            override fun identifiers(jurisdiction: EngineJurisdiction): Identifiers = ids
        }

    @Test
    fun `every problem is reported at once by path and code and no value is carried`() {
        val problems = listOf(FieldProblem("egn", "invalid_egn"), FieldProblem("children[0].personalId", "invalid_egn"))
        val validator = DetailsValidator(rules(problems), OpenHealthData)
        val e = shouldThrow<FieldValidationException> { validator.validate(jurisdiction, blank.copy(egn = "999")) }
        e.errors.map { it.field to it.code } shouldBe listOf("egn" to "invalid_egn", "children[0].personalId" to "invalid_egn")
        e.message shouldBe "validation_failed"
    }

    @Test
    fun `valid details come back normalised`() {
        val validator = DetailsValidator(rules(emptyList()), OpenHealthData)
        validator.validate(jurisdiction, blank.copy(firstName = " Ana ")).firstName shouldBe "Ana"
    }

    @Test
    fun `the scheme of each distinct valid personal number is listed`() {
        val details =
            normaliser.normalise(
                blank.copy(
                    egn = "1234567890",
                    children = listOf(ChildDetails(personalId = "1234567890"), ChildDetails(personalId = "short")),
                ),
            )
        val validator = DetailsValidator(rules(emptyList()), OpenHealthData)
        validator.schemes(jurisdiction, details) shouldBe mapOf("1234567890" to "toy_personal")
    }
}
