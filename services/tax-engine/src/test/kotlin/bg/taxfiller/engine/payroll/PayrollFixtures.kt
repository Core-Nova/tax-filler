package bg.taxfiller.engine.payroll

import bg.taxfiller.engine.model.PayrollBirthGroup
import bg.taxfiller.engine.model.PayrollComputed
import bg.taxfiller.engine.model.PayrollContract
import bg.taxfiller.engine.model.PayrollDeclarationsComputed
import bg.taxfiller.engine.model.PayrollDeclarationsInput
import bg.taxfiller.engine.model.PayrollEmployer
import bg.taxfiller.engine.model.PayrollEntry
import bg.taxfiller.engine.model.PayrollInput
import bg.taxfiller.engine.model.PayrollPerson
import bg.taxfiller.engine.model.PayrollSeniority
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.payroll.DeclarationBuilder
import bg.taxfiller.engine.rules.payroll.PayrollCalculator
import bg.taxfiller.engine.rules.payroll.PayrollIdentifiers
import bg.taxfiller.engine.rules.payroll.PayrollPack
import java.math.BigDecimal

/** The payroll pack of 2026 and an ordinary month for the tests of TX11; nobody in them exists. */
object PayrollFixtures {
    val pack: PayrollPack = PayrollPack.load(PackPaths.of(2026))

    val contract =
        PayrollContract(
            insuredKind = "01",
            birthGroup = PayrollBirthGroup.AFTER_1959,
            floorRow = 70,
            professionGroup = 2,
            accidentActivity = "62",
        )

    /** November 2026, 1 500.00 a month and ten years of service: example A of the skill. */
    val month =
        PayrollInput(
            period = "2026-11",
            contract = contract,
            basicPay = BigDecimal("1500.00"),
            seniority = PayrollSeniority(10),
        )

    fun compute(input: PayrollInput): PayrollComputed = PayrollCalculator(pack).compute(input)

    fun codes(input: PayrollInput): List<String> = compute(input).findings.map { it.code }

    const val EMPLOYER = "000000018"

    /** A number that is good by the fixtures' own rule only; the check digits are the country adapter's. */
    const val PERSON = "0000000001"

    private val identifiers =
        object : PayrollIdentifiers {
            override fun homePerson(number: String): Boolean = number == PERSON

            override fun liable(number: String): Boolean = number == EMPLOYER
        }

    fun entry(
        ref: String = "a",
        payroll: PayrollInput? = month,
    ) = PayrollEntry(ref, PayrollPerson(PERSON, "0", "Примерова", "ПП"), payroll, personActivity = "6210")

    fun declarations(vararg entries: PayrollEntry) =
        PayrollDeclarationsInput(
            entries.first().let { it.payroll?.period ?: it.civil!!.period },
            PayrollEmployer(EMPLOYER),
            entries.toList(),
        )

    fun declare(input: PayrollDeclarationsInput): PayrollDeclarationsComputed = DeclarationBuilder(pack, identifiers).build(input)
}
