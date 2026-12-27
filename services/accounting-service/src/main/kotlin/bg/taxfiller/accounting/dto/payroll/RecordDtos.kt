package bg.taxfiller.accounting.dto.payroll

import bg.taxfiller.accounting.model.payroll.ContractTerms
import com.fasterxml.jackson.databind.JsonNode
import jakarta.validation.constraints.NotNull
import java.math.BigDecimal
import java.time.LocalDate
import java.util.UUID

/** `PayrollPersonSummary`: a person in a list, without an identifier and without a health or pension fact. */
data class PayrollPersonSummary(
    val entityId: UUID,
    val clientId: UUID,
    val firstName: String,
    val middleName: String?,
    val lastName: String,
    val birthGroup: String,
)

/** `PayrollPersonData`: one person; the identifier is always masked. */
data class PayrollPersonData(
    val entityId: UUID,
    val clientId: UUID,
    val firstName: String,
    val middleName: String?,
    val lastName: String,
    val birthGroup: String,
    val identifierKind: String?,
    val identifierMasked: String?,
    val reducedCapacity: Boolean,
    val pensioner: Boolean,
    val pensionByChoice: Boolean,
    val notes: String?,
)

/** `PayrollContractData`: an employment contract with its terms by date. */
data class PayrollContractData(
    val entityId: UUID,
    val clientId: UUID,
    val personId: UUID,
    val number: String,
    val signedOn: LocalDate?,
    val startedOn: LocalDate,
    val endedOn: LocalDate?,
    val main: Boolean,
    val registerStartedOn: LocalDate?,
    val registerEndedOn: LocalDate?,
    val terms: List<ContractTerms>,
)

/** `PayrollAmendment`: the terms that change [from] a day on, as a JSON merge patch over those before it. */
data class PayrollAmendment(
    @field:NotNull val from: LocalDate? = null,
    @field:NotNull val changes: JsonNode? = null,
)

/** `PayrollAbsenceData`. */
data class PayrollAbsenceData(
    val entityId: UUID,
    val clientId: UUID,
    val contractId: UUID,
    val kind: String,
    val from: LocalDate,
    val to: LocalDate,
    val continuation: Boolean,
    val insuredElsewhere: Boolean,
    val dailyPay: BigDecimal?,
)

/** `PayrollCivilPaymentData`. */
data class PayrollCivilPaymentData(
    val entityId: UUID,
    val clientId: UUID,
    val personId: UUID,
    val kind: String,
    val contractNumber: String?,
    val contractDate: LocalDate?,
    val amount: BigDecimal,
    val paidOn: LocalDate,
    val days: Int?,
    val insuredElsewhere: Boolean,
    val selfInsured: Boolean,
    val withholdInFourthQuarter: Boolean,
)
