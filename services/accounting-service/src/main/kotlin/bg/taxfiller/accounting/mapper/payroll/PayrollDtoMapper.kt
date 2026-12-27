package bg.taxfiller.accounting.mapper.payroll

import bg.taxfiller.accounting.dto.payroll.PayrollAbsenceData
import bg.taxfiller.accounting.dto.payroll.PayrollCivilPaymentData
import bg.taxfiller.accounting.dto.payroll.PayrollContractData
import bg.taxfiller.accounting.dto.payroll.PayrollPersonData
import bg.taxfiller.accounting.dto.payroll.PayrollPersonSummary
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.payroll.CivilPayment
import bg.taxfiller.accounting.model.payroll.EmploymentContract
import bg.taxfiller.accounting.model.payroll.PayrollAbsence
import bg.taxfiller.accounting.model.payroll.PayrollPerson
import bg.taxfiller.records.RecordEnvelope
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.UUID

/** The people, contracts, absences and payments of payroll, model and wire. */
class PayrollDtoMapper(
    private val requests: RequestMapper,
    private val json: ObjectMapper,
) {
    /** The fields of a new record; 400 naming the first that is missing or of the wrong shape. */
    fun <T : Any> read(
        type: Class<T>,
        body: JsonNode,
    ): T = TypedPatch(json, type).read(body)

    /** The employer a new person belongs to; a contract, an absence or a payment follows its person or contract. */
    fun entityOf(body: JsonNode): UUID =
        body.path("entityId").textValue()?.let { runCatching { UUID.fromString(it) }.getOrNull() }
            ?: throw ValidationFailedException("entityId", "required")

    fun summary(view: RecordView<PayrollPerson>): RecordEnvelope<PayrollPersonSummary> {
        val record = view.record
        val data =
            with(record.data) { PayrollPersonSummary(record.entityId, record.clientId, firstName, middleName, lastName, birthGroup) }
        return requests.envelope(view, data)
    }

    fun person(view: RecordView<PayrollPerson>): RecordEnvelope<PayrollPersonData> {
        val record = view.record
        val person = record.data
        return requests.envelope(
            view,
            PayrollPersonData(
                entityId = record.entityId,
                clientId = record.clientId,
                firstName = person.firstName,
                middleName = person.middleName,
                lastName = person.lastName,
                birthGroup = person.birthGroup,
                identifierKind = person.identifierKind,
                identifierMasked = person.identifier?.let(Masks::identifier),
                reducedCapacity = person.reducedCapacity,
                pensioner = person.pensioner,
                pensionByChoice = person.pensionByChoice,
                notes = person.notes,
            ),
        )
    }

    fun contract(view: RecordView<EmploymentContract>): RecordEnvelope<PayrollContractData> {
        val record = view.record
        val contract = record.data
        return requests.envelope(
            view,
            PayrollContractData(
                entityId = record.entityId,
                clientId = record.clientId,
                personId = contract.personId,
                number = contract.number,
                signedOn = contract.signedOn,
                startedOn = contract.startedOn,
                endedOn = contract.endedOn,
                main = contract.main,
                registerStartedOn = contract.registerStartedOn,
                registerEndedOn = contract.registerEndedOn,
                terms = contract.terms,
            ),
        )
    }

    fun absence(view: RecordView<PayrollAbsence>): RecordEnvelope<PayrollAbsenceData> {
        val record = view.record
        val absence = record.data
        return requests.envelope(
            view,
            PayrollAbsenceData(
                entityId = record.entityId,
                clientId = record.clientId,
                contractId = absence.contractId,
                kind = absence.kind,
                from = absence.from,
                to = absence.to,
                continuation = absence.continuation,
                insuredElsewhere = absence.insuredElsewhere,
                dailyPay = absence.dailyPay,
            ),
        )
    }

    fun payment(view: RecordView<CivilPayment>): RecordEnvelope<PayrollCivilPaymentData> {
        val record = view.record
        val payment = record.data
        return requests.envelope(
            view,
            PayrollCivilPaymentData(
                entityId = record.entityId,
                clientId = record.clientId,
                personId = payment.personId,
                kind = payment.kind,
                contractNumber = payment.contractNumber,
                contractDate = payment.contractDate,
                amount = payment.amount,
                paidOn = payment.paidOn,
                days = payment.days,
                insuredElsewhere = payment.insuredElsewhere,
                selfInsured = payment.selfInsured,
                withholdInFourthQuarter = payment.withholdInFourthQuarter,
            ),
        )
    }
}
