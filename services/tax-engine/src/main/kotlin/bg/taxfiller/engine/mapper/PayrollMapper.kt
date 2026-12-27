package bg.taxfiller.engine.mapper

import bg.taxfiller.engine.dto.CivilContractResponse
import bg.taxfiller.engine.dto.PayrollActivityItem
import bg.taxfiller.engine.dto.PayrollCodeItem
import bg.taxfiller.engine.dto.PayrollDayOffItem
import bg.taxfiller.engine.dto.PayrollDeclarationsResponse
import bg.taxfiller.engine.dto.PayrollFieldItem
import bg.taxfiller.engine.dto.PayrollFloorItem
import bg.taxfiller.engine.dto.PayrollInsuredKindItem
import bg.taxfiller.engine.dto.PayrollLayoutResponse
import bg.taxfiller.engine.dto.PayrollMonthItem
import bg.taxfiller.engine.dto.PayrollPeriodItem
import bg.taxfiller.engine.dto.PayrollRateItem
import bg.taxfiller.engine.dto.PayrollResponse
import bg.taxfiller.engine.dto.PayrollRuleItem
import bg.taxfiller.engine.model.CivilContractComputed
import bg.taxfiller.engine.model.PackNote
import bg.taxfiller.engine.model.PayrollComputed
import bg.taxfiller.engine.model.PayrollDeclarationsComputed
import bg.taxfiller.engine.rules.payroll.PayrollPack
import bg.taxfiller.engine.rules.payroll.PayrollRates
import java.time.YearMonth

/** The pack an answer was made with. */
data class PayrollSource(
    val taxYear: Int,
    val version: String,
    val checksum: String,
    val pack: PayrollPack,
)

/** From the payroll rules and results to the shapes of the contract (TX11). */
object PayrollMapper {
    private const val MONTHS = 12

    fun payroll(
        period: String,
        source: PayrollSource,
        computed: PayrollComputed,
    ): PayrollResponse =
        PayrollResponse(
            period = period,
            currency = source.pack.main.currency,
            packVersion = source.version,
            packChecksum = source.checksum,
            blocked = computed.blocked,
            days = computed.days,
            lines = computed.lines,
            insurable = computed.insurable,
            contributions = computed.contributions,
            tax = computed.tax,
            totals = computed.totals,
            findings = computed.findings,
            verify = source.pack.verify(computed.topics),
            notChecked = source.pack.notChecked,
        )

    fun civil(
        period: String,
        source: PayrollSource,
        computed: CivilContractComputed,
    ): CivilContractResponse =
        CivilContractResponse(
            period = period,
            currency = source.pack.main.currency,
            packVersion = source.version,
            packChecksum = source.checksum,
            result = computed,
            verify = source.pack.verify(emptySet()),
            notChecked = source.pack.notChecked,
        )

    fun declarations(
        period: String,
        source: PayrollSource,
        computed: PayrollDeclarationsComputed,
    ): PayrollDeclarationsResponse =
        PayrollDeclarationsResponse(
            period = period,
            currency = source.pack.main.currency,
            packVersion = source.version,
            packChecksum = source.checksum,
            blocked = computed.blocked,
            declaration1 = computed.declaration1,
            declaration6 = computed.declaration6,
            accounts = computed.accounts,
            fileAvailable = false,
            fileNote = source.pack.declarations.fileNote,
            findings = computed.findings,
            verify = source.pack.verify(computed.topics),
            notChecked = source.pack.notChecked,
        )

    fun layout(source: PayrollSource): PayrollLayoutResponse {
        val pack = source.pack
        val codes = pack.codes
        return PayrollLayoutResponse(
            taxYear = source.taxYear,
            currency = pack.main.currency,
            packVersion = source.version,
            packChecksum = source.checksum,
            periods = periods(pack),
            months = (1..MONTHS).map { YearMonth.of(source.taxYear, it) }.map { PayrollMonthItem("$it", pack.workingDays(it)) },
            daysOff = pack.calendar.daysOff.map { PayrollDayOffItem(it.date, it.name, it.substitute, it.verify) },
            rates = rates(pack),
            insuredKinds = codes.insuredKinds.map { PayrollInsuredKindItem(it.code, it.name, it.group != null, it.floor, it.category) },
            professionGroups = pack.tables.professionGroups.map { PayrollCodeItem("${it.group}", it.name, null, false) },
            floors = floors(pack),
            activities =
                pack.tables.accidentRates.map { a ->
                    PayrollActivityItem(a.code, a.name, a.rates.mapValues { PayrollRates.percentText(it.value) })
                },
            payItems = codes.payItems.map { PayrollCodeItem(it.kind, it.name, it.legalRef, it.verify) },
            absences = codes.absences.map { PayrollCodeItem(it.kind, it.name, it.legalRef, false) },
            deductions = codes.deductions.map { PayrollCodeItem(it.kind, it.name, it.legalRef, false) },
            civilKinds = codes.civilKinds.map { PayrollCodeItem(it.code, it.name, it.legalRef, false) },
            declaration1 = pack.declarations.declaration1.map { PayrollFieldItem(it.key, it.name) },
            declaration6 = pack.declarations.declaration6.map { PayrollFieldItem(it.field, it.name) },
            paymentKinds = pack.declarations.paymentKinds.map { PayrollCodeItem(it.code, it.name, null, false) },
            rules = pack.rules.map { PayrollRuleItem(it.code, it.severity, it.text, it.legalRef) },
            fileNote = pack.declarations.fileNote,
            verify = pack.main.verify.map { PackNote(it.key, it.text) },
            notChecked = pack.notChecked,
        )
    }

    private fun periods(pack: PayrollPack): List<PayrollPeriodItem> =
        pack.main.periods.map {
            PayrollPeriodItem(
                it.from,
                it.to,
                it.cap,
                it.selfInsuredMinimum,
                it.minimumWage,
                it.minimumHourlyWage,
                it.foodVoucherTaxFree,
                it.legalRef,
            )
        }

    private fun rates(pack: PayrollPack): List<PayrollRateItem> =
        pack.main.contributions.map {
            PayrollRateItem(
                kind = it.kind.name,
                fund = it.fund,
                group = it.group.name,
                from = it.from,
                to = it.to,
                birthGroup = it.born?.name,
                categories = it.categories,
                insuredKinds = it.insuredKinds,
                employerPercent = PayrollRates.percentText(it.employer),
                employeePercent = PayrollRates.percentText(it.employee),
                legalRef = it.legalRef,
            )
        }

    private fun floors(pack: PayrollPack): List<PayrollFloorItem> {
        val groups = pack.tables.professionGroups.map { it.group }
        val starts = pack.main.periods.map { it.from }
        return pack.tables.floors.map { row ->
            val values =
                starts.associateWith { from ->
                    groups.map { pack.floor(YearMonth.parse(from), row.row, it)?.toPlainString() }
                }
            PayrollFloorItem(row.row, row.codes, row.name, values)
        }
    }
}
