package bg.taxfiller.engine.corporate

import bg.taxfiller.engine.model.CorporateReturnComputed
import bg.taxfiller.engine.model.CorporateReturnInput
import bg.taxfiller.engine.model.CorporateStatements
import bg.taxfiller.engine.model.RuleFinding
import bg.taxfiller.engine.rules.DueDates
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.rules.corporate.CorporatePack
import bg.taxfiller.engine.rules.corporate.CorporateReturnCalculator
import java.math.BigDecimal

/** The company tax pack of 2026 and a plain company for the tests of TX13; it does not exist. */
object CorporateFixtures {
    val packs = RulePacks()
    private val key = PackPaths.of(2026)
    val pack: CorporatePack = packs.corporate(key)
    val dates = DueDates(packs.deadlines(key), packs.holidays(key))

    /** A profit of 100 000. */
    val company = CorporateReturnInput("company", CorporateStatements(money("300000"), money("200000")))

    fun compute(input: CorporateReturnInput): CorporateReturnComputed = CorporateReturnCalculator(pack, dates).compute(input)

    fun money(text: String): BigDecimal = BigDecimal(text).setScale(2)

    fun codes(findings: List<RuleFinding>): List<String> = findings.map { it.code.removePrefix("corporate.") }
}
