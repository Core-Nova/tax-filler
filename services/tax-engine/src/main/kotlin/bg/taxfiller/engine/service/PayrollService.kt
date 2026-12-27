package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.CivilContractResponse
import bg.taxfiller.engine.dto.PayrollDeclarationsResponse
import bg.taxfiller.engine.dto.PayrollLayoutResponse
import bg.taxfiller.engine.dto.PayrollResponse
import bg.taxfiller.engine.mapper.PayrollMapper
import bg.taxfiller.engine.mapper.PayrollSource
import bg.taxfiller.engine.model.CivilContractInput
import bg.taxfiller.engine.model.PayrollDeclarationsInput
import bg.taxfiller.engine.model.PayrollEntry
import bg.taxfiller.engine.model.PayrollInput
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.rules.payroll.CivilContractCalculator
import bg.taxfiller.engine.rules.payroll.DeclarationBuilder
import bg.taxfiller.engine.rules.payroll.PayrollCalculator
import bg.taxfiller.engine.rules.payroll.PayrollIdentifiers
import bg.taxfiller.engine.rules.payroll.PayrollPack
import bg.taxfiller.jurisdiction.IdentifierCheck
import bg.taxfiller.jurisdiction.IdentifierKind
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import java.math.BigDecimal
import java.time.YearMonth

/**
 * Payroll of one month (TX11): a person's pay, a civil contract, and declarations 1 and 6 as data. All rules are the pack's
 * (`rules/payroll`); this class checks the request, picks the pack and builds the answers. Stateless: pay, names and identifiers come
 * with the call, are never stored and never logged. It makes no file for the tax authority: the file's specification is not here.
 */
@Service
class PayrollService(
    private val packs: RulePacks,
    private val registry: JurisdictionRegistry,
) {
    fun layout(key: JurisdictionKey): PayrollLayoutResponse = PayrollMapper.layout(source(key))

    fun compute(
        key: JurisdictionKey,
        input: PayrollInput,
    ): PayrollResponse {
        val source = source(key)
        require(key, source.pack, input)
        return PayrollMapper.payroll(input.period, source, PayrollCalculator(source.pack).compute(input))
    }

    fun civil(
        key: JurisdictionKey,
        input: CivilContractInput,
    ): CivilContractResponse {
        val source = source(key)
        require(key, source.pack, input)
        return PayrollMapper.civil(input.period, source, CivilContractCalculator(source.pack).compute(input))
    }

    fun declarations(
        key: JurisdictionKey,
        input: PayrollDeclarationsInput,
    ): PayrollDeclarationsResponse {
        val source = source(key)
        periodOf(key, input.period)
        if (input.entries.size > MAX_ENTRIES) {
            throw ProblemException(HttpStatus.PAYLOAD_TOO_LARGE, "payroll_input_too_large", "Too many people for one call")
        }
        if (input.entries.distinctBy { it.ref }.size !=
            input.entries.size
        ) {
            throw badRequest("payroll_entry_invalid", "A reference is there twice")
        }
        input.entries.forEach { require(key, source.pack, it, input.period) }
        (listOfNotNull(input.paidIn) + input.taxPaid.orEmpty().map { it.month } + input.declaration6.orEmpty().map { it.period })
            .forEach(::month)
        val computed = DeclarationBuilder(source.pack, identifiers(key, source.pack)).build(input)
        return PayrollMapper.declarations(input.period, source, computed)
    }

    private fun source(key: JurisdictionKey): PayrollSource {
        val pack = packs.payroll(key)
        return PayrollSource(key.taxYear, packs.header(key).version, packs.checksum(key), pack)
    }

    private fun month(text: String): YearMonth =
        runCatching { YearMonth.parse(text) }.getOrNull() ?: throw badRequest("payroll_period_invalid", "The period is not YYYY-MM")

    private fun periodOf(
        key: JurisdictionKey,
        text: String,
    ): YearMonth {
        val month = month(text)
        if (month.year != key.taxYear) throw badRequest("payroll_period_outside_year", "The period is not in the year of the path")
        return month
    }

    /** One of the two calculations, for the month of the declarations. */
    private fun require(
        key: JurisdictionKey,
        pack: PayrollPack,
        entry: PayrollEntry,
        period: String,
    ) {
        if ((entry.payroll == null) == (entry.civil == null)) {
            throw badRequest("payroll_entry_invalid", "An entry has either payroll or civil")
        }
        entry.payroll?.let { require(key, pack, it) }
        entry.civil?.let { require(key, pack, it) }
        if ((entry.payroll?.period ?: entry.civil?.period) != period) {
            throw badRequest("payroll_entry_invalid", "An entry is for another month than the declarations")
        }
    }

    private fun require(
        key: JurisdictionKey,
        pack: PayrollPack,
        input: PayrollInput,
    ) {
        val month = periodOf(key, input.period)
        known("insuredKind", listOf(input.contract.insuredKind)) { pack.insuredKind(it) }
        known("items", input.items.map { it.kind }) { pack.payItem(it) }
        known("absences", input.absences.map { it.kind }) { pack.absence(it) }
        known("deductions", input.deductions.map { it.kind }) { pack.deduction(it) }
        val contract = input.contract
        val sums =
            listOf(input.basicPay, input.earlierInsurable) + input.items.map { it.amount } + input.deductions.map { it.amount } +
                input.absences.mapNotNull { it.dailyPay } + listOfNotNull(input.seniority?.percentPerYear)
        val counts = input.absences.map { it.days } + listOfNotNull(input.daysWorked, input.seniority?.fullYears)
        val outside =
            contract.startedOn?.let { YearMonth.from(it) > month } == true || contract.endedOn?.let { YearMonth.from(it) < month } == true
        val hours = contract.statutoryDailyHours
        val wrongHours = hours.signum() <= 0 || hours > DAY || contract.agreedDailyHours.signum() <= 0 || contract.agreedDailyHours > DAY
        when {
            sums.any { it.signum() < 0 } || counts.any { it < 0 } -> throw badRequest("payroll_value_invalid", "A value is negative")
            counts.any { it > MAX_COUNT } -> throw badRequest("payroll_value_invalid", "A number of days or years is too large")
            wrongHours -> throw badRequest("payroll_value_invalid", "The daily hours are not between 0 and 24")
            contract.category !in CATEGORIES -> throw badRequest("payroll_value_invalid", "The labour category is 1, 2 or 3")
            outside -> throw badRequest("payroll_value_invalid", "The contract is not active in the month")
        }
    }

    private fun require(
        key: JurisdictionKey,
        pack: PayrollPack,
        input: CivilContractInput,
    ) {
        periodOf(key, input.period)
        known("kind", listOf(input.kind)) { pack.civilKind(it) }
        if (input.amount.signum() < 0 ||
            input.earlierInsurable.signum() < 0
        ) {
            throw badRequest("payroll_value_invalid", "A value is negative")
        }
    }

    /** Names the field of an unknown code, never the code itself. */
    private fun known(
        field: String,
        codes: List<String>,
        find: (String) -> Any?,
    ) {
        if (codes.any { find(it) == null }) throw badRequest("payroll_code_unknown", "Unknown code in $field; see payroll/layout")
    }

    /** The country's own schemes; a country without an adapter here has none to check with. */
    private fun identifiers(
        key: JurisdictionKey,
        pack: PayrollPack,
    ): PayrollIdentifiers {
        val supported = registry.supports(key)
        val people = if (supported) registry.identifierValidators(key, IdentifierKind.PERSONAL_ID) else emptyList()
        val home = people.filter { it.scheme == pack.declarations.personScheme }
        val companies = if (supported) registry.identifierValidators(key, IdentifierKind.COMPANY_ID) else emptyList()
        return object : PayrollIdentifiers {
            override fun homePerson(number: String): Boolean = home.any { it.check(number) is IdentifierCheck.Valid }

            override fun liable(number: String): Boolean = (companies + home).any { it.check(number) is IdentifierCheck.Valid }
        }
    }

    private fun badRequest(
        code: String,
        title: String,
    ) = ProblemException(HttpStatus.BAD_REQUEST, code, title)

    private companion object {
        const val MAX_ENTRIES = 5_000
        const val MAX_COUNT = 100
        val DAY = BigDecimal(24)
        val CATEGORIES = 1..3
    }
}
