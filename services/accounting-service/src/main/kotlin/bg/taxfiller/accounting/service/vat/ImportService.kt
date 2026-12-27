package bg.taxfiller.accounting.service.vat

import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.NotVatRegisteredException
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.EntrySource
import bg.taxfiller.accounting.model.vat.EntryStatus
import bg.taxfiller.accounting.model.vat.LedgerRow
import bg.taxfiller.accounting.model.vat.ReadFiles
import bg.taxfiller.accounting.model.vat.SourceFile
import bg.taxfiller.accounting.model.vat.VatEngine
import bg.taxfiller.accounting.model.vat.VatImport
import bg.taxfiller.accounting.model.vat.VatPeriod
import bg.taxfiller.accounting.repository.vat.ImportStore
import bg.taxfiller.accounting.repository.vat.LedgerStore
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.accounting.service.month.sha256
import bg.taxfiller.records.DuplicateRecordException
import java.util.UUID

/**
 * Reads the files another program made for a month into its ledgers (history of a client the firm takes over). The rows
 * come in as `ready`; those that look like an entry already there come in as `draft` for a person to look at. The
 * uploaded files themselves are not kept, only their names and checksum.
 */
class ImportService(
    private val imports: ImportStore,
    private val ledgers: LedgerStore,
    private val periods: PeriodService,
    private val entries: EntryService,
    private val engine: VatEngine,
    private val support: RecordSupport,
) {
    fun import(
        caller: Caller,
        periodId: UUID,
        files: List<SourceFile>,
    ): VatImport {
        val month = support.transactions.inFirm(caller.firmId) { periods.openForEntries(caller, periodId) }
        val names = files.map { it.name.uppercase() }
        if (files.isEmpty() || names.size != names.toSet().size) throw ValidationFailedException("files", "invalid")
        if (files.sumOf { it.contentBase64.length } > MAX_CHARS) throw ValidationFailedException("files", "too_long")
        val checksum =
            sha256(
                files
                    .sortedBy {
                        it.name.uppercase()
                    }.joinToString("\n") { "${it.name.uppercase()} ${it.contentBase64}" }
                    .toByteArray(),
            )
        val read = engine.read(month.data.month.year, files)
        return support.transactions.inFirm(caller.firmId) {
            val period = periods.openForEntries(caller, periodId)
            requireSamePackage(caller, period, read)
            if (imports.exists(caller.firmId, periodId, checksum)) throw DuplicateRecordException()
            store(caller, period, names, checksum, read)
        }
    }

    private fun store(
        caller: Caller,
        period: Stored<VatPeriod>,
        names: List<String>,
        checksum: String,
        read: ReadFiles,
    ): VatImport {
        val id = UUID.randomUUID()
        val import =
            VatImport(id, period.id, checksum, names.sorted(), read.rows.size, 0, read.declaredCells, read.findings, support.now())
        imports.insert(caller.firmId, import, caller.sub)
        val rows = read.rows.map { NewEntry(shaped(it), EntrySource.IMPORT, importId = id, status = EntryStatus.READY) }
        entries.add(caller, period, rows)
        support.history(RecordTypes.VAT_PERIOD, period, support.edited(caller, listOf("entries")))
        return import.copy(duplicates = ledgers.draftDuplicates(caller.firmId, id))
    }

    /** A row of another program in the shape this service stores; one that has none refuses the whole package. */
    private fun shaped(row: LedgerRow): EntryFields =
        try {
            EntryRules.checked(row.fields)
        } catch (e: ValidationFailedException) {
            throw ValidationFailedException("files", "invalid_row").apply { initCause(e) }
        }

    /** The files must be of this month and of this VAT number; a package that names neither cannot be placed. */
    private fun requireSamePackage(
        caller: Caller,
        period: Stored<VatPeriod>,
        read: ReadFiles,
    ) {
        if (read.month != period.data.month) throw ValidationFailedException("files", "other_period")
        val registration = periods.registrationOf(caller, period) ?: throw NotVatRegisteredException()
        if (read.vatNumber != null && read.vatNumber != registration.vatNumber) throw ValidationFailedException("files", "other_vat_number")
    }

    private companion object {
        /** Base64 characters of one package: about 15 MB of ledger files, tens of thousands of rows. */
        const val MAX_CHARS = 20_000_000
    }
}
