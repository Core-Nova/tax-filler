package bg.taxfiller.accounting.metrics

import bg.taxfiller.accounting.model.AccountingMetrics
import io.micrometer.core.instrument.MeterRegistry

/**
 * `accounting.vat.entries{source}`: ledger entries made; `accounting.vat.periods{status}`: months moved to a status;
 * `accounting.payroll.runs{status}`: payroll months moved to a status;
 * `accounting.books.posted{source}`: journal entries posted; `accounting.books.periods{kind,status}`: book months and years moved;
 * `accounting.corporate.years{status}`: company tax years moved to a status;
 * `accounting.engine.calls{operation,outcome}`: calls to tax-engine. Tags are codes only, never an id or an amount.
 */
class MicrometerAccountingMetrics(
    private val registry: MeterRegistry,
) : AccountingMetrics {
    override fun entriesCreated(
        source: String,
        count: Int,
    ) = registry.counter("accounting.vat.entries", "source", source).increment(count.toDouble())

    override fun periodMoved(status: String) = registry.counter("accounting.vat.periods", "status", status).increment()

    override fun payrollMoved(status: String) = registry.counter("accounting.payroll.runs", "status", status).increment()

    override fun journalPosted(source: String) = registry.counter("accounting.books.posted", "source", source).increment()

    override fun booksMoved(
        kind: String,
        status: String,
    ) = registry.counter("accounting.books.periods", "kind", kind, "status", status).increment()

    override fun corporateMoved(status: String) = registry.counter("accounting.corporate.years", "status", status).increment()

    override fun engineCall(
        operation: String,
        outcome: String,
    ) = registry.counter("accounting.engine.calls", "operation", operation, "outcome", outcome).increment()
}
