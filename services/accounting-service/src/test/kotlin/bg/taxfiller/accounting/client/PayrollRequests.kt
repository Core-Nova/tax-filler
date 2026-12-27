package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.model.payroll.AbsenceDays
import bg.taxfiller.accounting.model.payroll.CivilRequest
import bg.taxfiller.accounting.model.payroll.ContractTerms
import bg.taxfiller.accounting.model.payroll.DeclarationEntry
import bg.taxfiller.accounting.model.payroll.DeclarationFacts
import bg.taxfiller.accounting.model.payroll.DeclarationsRequest
import bg.taxfiller.accounting.model.payroll.DeclaredPerson
import bg.taxfiller.accounting.model.payroll.KindAmount
import bg.taxfiller.accounting.model.payroll.PayComparison
import bg.taxfiller.accounting.model.payroll.PayRequest
import bg.taxfiller.accounting.model.payroll.RunFigures
import bg.taxfiller.accounting.model.payroll.TaxPaid
import java.math.BigDecimal
import java.time.LocalDate
import java.time.YearMonth

/** One of each question to tax-engine, about people who do not exist (identifiers are zeros and a last digit). */
internal object PayrollRequests {
    private val month: YearMonth = YearMonth.of(2026, 6)

    val pay =
        PayRequest(
            month = month,
            birthGroup = "AFTER_1959",
            terms =
                ContractTerms(
                    from = LocalDate.of(2026, 1, 1),
                    basicPay = BigDecimal("1500.00"),
                    agreedDailyHours = BigDecimal("4"),
                    insuredKind = "01",
                    accidentActivity = "62",
                    floorRow = 58,
                    professionGroup = 2,
                    seniorityPercent = BigDecimal("0.6"),
                ),
            startedOn = LocalDate.of(2026, 1, 1),
            endedOn = null,
            main = true,
            seniorityYears = 3,
            items = listOf(KindAmount("BONUS", BigDecimal("100.00"))),
            absences = listOf(AbsenceDays("UNPAID_REQUESTED", 2)),
            deductions = listOf(KindAmount("OTHER_AGREED", BigDecimal("10.00"), consent = true)),
            daysWorked = null,
            earlierInsurable = BigDecimal("0.00"),
            reducedCapacity = false,
            comparison = PayComparison(previousGross = BigDecimal("1600.00"), leaveBalance = 12, unpaidDaysBefore = 1),
        )

    val civil =
        CivilRequest(
            month = month,
            kind = "307",
            amount = BigDecimal("1000.00"),
            birthGroup = "AFTER_1959",
            insuredElsewhere = false,
            pensioner = false,
            pensionByChoice = false,
            selfInsured = false,
            withholdInFourthQuarter = false,
            earlierInsurable = BigDecimal("0.00"),
        )

    val declarations =
        DeclarationsRequest(
            month = month,
            employerId = "000000000",
            guaranteeFund = true,
            entries =
                listOf(
                    DeclarationEntry(
                        ref = "contract-1",
                        person = DeclaredPerson("0000000001", "personal_number", "Личност", "ПП"),
                        pay = pay,
                        facts = DeclarationFacts("6201", hoursWorked = 80, registerStartedOn = LocalDate.of(2026, 1, 1)),
                    ),
                    DeclarationEntry(
                        ref = "payment-1",
                        person = DeclaredPerson("0000000002", "foreigner_number", "Друга", "П"),
                        civil = civil,
                        facts = DeclarationFacts(civilDays = 5),
                    ),
                ),
            activeContracts = listOf("contract-1", "payment-1"),
            figures = RunFigures(paidIn = YearMonth.of(2026, 7), taxPaid = listOf(TaxPaid(YearMonth.of(2026, 7), BigDecimal("90.00")))),
        )
}
