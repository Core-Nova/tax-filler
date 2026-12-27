package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.model.payroll.RunInput
import bg.taxfiller.accounting.model.payroll.StoredInput
import bg.taxfiller.accounting.repository.payroll.RunInputStore
import bg.taxfiller.accounting.service.SealedRef
import bg.taxfiller.accounting.service.SealedValues
import java.util.UUID

/** What was entered for each contract of a month, sealed; every call runs in the caller's transaction. */
class RunInputs(
    private val store: RunInputStore,
    private val values: SealedValues,
) {
    fun ofRun(
        firmId: UUID,
        runId: UUID,
    ): List<StoredInput> {
        val rows = store.ofRun(firmId, runId)
        val opened = values.all(firmId, TYPE, rows.map { it.id }, RunInput::class.java)
        return rows.map { StoredInput(it.id, it.contractId, it.version, opened[it.id] ?: RunInput()) }
    }

    fun put(
        firmId: UUID,
        runId: UUID,
        contractId: UUID,
        input: RunInput,
    ) {
        val row = store.touch(firmId, runId, contractId)
        values.put(SealedRef(firmId, TYPE, row.id), input)
    }

    /** The sealed values of a month about to be deleted; its rows go with it. */
    fun forgetRun(
        firmId: UUID,
        runId: UUID,
    ) = store.ofRun(firmId, runId).forEach { values.delete(SealedRef(firmId, TYPE, it.id)) }

    /** The sealed values of a contract about to be deleted; its rows go with it. */
    fun forgetContract(
        firmId: UUID,
        contractId: UUID,
    ) = store.ofContract(firmId, contractId).forEach { values.delete(SealedRef(firmId, TYPE, it.id)) }

    private companion object {
        const val TYPE = "payroll_run_input"
    }
}
