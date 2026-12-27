package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.mapper.Patched
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.payroll.ContractTerms
import bg.taxfiller.accounting.model.payroll.EmploymentContract
import com.fasterxml.jackson.databind.JsonNode
import java.time.LocalDate
import java.util.UUID

/** An agreement that changes a contract from a day on: only what it changes is entered, the rest stays as it was. */
class ContractAmendments(
    private val contracts: PayrollRecordService<EmploymentContract>,
    private val merge: TypedPatch<ContractTerms>,
) {
    /** Adds the terms valid from [from]: those of the day before with [changes] (a JSON merge patch) applied. */
    fun add(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        from: LocalDate,
        changes: JsonNode,
    ): RecordView<EmploymentContract> =
        contracts.change(caller, id, ifMatch) { contract ->
            val before =
                contract.terms.filter { it.from.isBefore(from) }.maxByOrNull { it.from }
                    ?: throw ValidationFailedException("from", "before_start")
            val terms = merge.apply(before.copy(agreementNumber = null), changes).value.copy(from = from)
            Patched(contract.copy(terms = contract.terms + terms), listOf("terms"))
        }
}
