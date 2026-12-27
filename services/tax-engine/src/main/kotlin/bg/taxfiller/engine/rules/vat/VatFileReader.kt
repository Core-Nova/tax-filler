package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.VatCallOffRow
import bg.taxfiller.engine.model.VatFinding
import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatLedgerRow
import bg.taxfiller.engine.model.VatRead
import bg.taxfiller.engine.model.VatRegistrant
import bg.taxfiller.engine.model.VatReturnInput
import bg.taxfiller.engine.model.VatReturnOptions
import bg.taxfiller.engine.model.VatViesRow
import java.math.BigDecimal
import java.nio.charset.Charset
import java.time.LocalDate
import java.time.YearMonth

/** One record that was read: its values by the names of `vat-files.yaml`, and where it stood. */
private class ReadRecord(
    val def: VatRecordDef,
    val line: Int,
    val values: Map<String, Any?>,
) {
    fun text(name: String): String? = values[name] as? String

    fun int(name: String): Int? = values[name] as? Int

    fun amount(name: String): BigDecimal? = values[name] as? BigDecimal

    fun period(name: String): YearMonth? = values[name] as? YearMonth
}

private class ReadFile(
    val def: VatFileDef,
    val records: List<ReadRecord>,
    val lines: Int,
    val findings: List<VatFinding>,
)

/**
 * Reads the files of a month made by any program back into rows (TX10), then checks them as a computed month: the row
 * rules, the declared cells against the ledgers, and whether the files belong together.
 */
class VatFileReader(
    private val pack: VatPack,
    private val calculator: VatCalculator,
) {
    /** [files] by the name of the pack, content as bytes. */
    fun read(files: Map<VatFileContent, ByteArray>): VatRead {
        val read = files.map { (content, bytes) -> content to readFile(pack.file(content), bytes) }.toMap()
        val declared = read[VatFileContent.RETURN]?.records?.firstOrNull()
        val periods = read.values.mapNotNull { f -> f.records.firstNotNullOfOrNull { it.period(PERIOD) } }
        val numbers = read.values.flatMap { f -> f.records.mapNotNull { it.text(VAT_NUMBER) } }
        val sales = rows(VatLedgerName.SALES, read[VatFileContent.SALES])
        val purchases = rows(VatLedgerName.PURCHASES, read[VatFileContent.PURCHASES])
        val vies = read[VatFileContent.VIES]?.records.orEmpty()
        val result =
            VatRead(
                period = periods.firstOrNull()?.toString(),
                vatNumber = numbers.firstOrNull(),
                registrantName = (listOfNotNull(declared) + vies).firstNotNullOfOrNull { it.text("registrantName") },
                declarantName = (listOfNotNull(declared) + vies).firstNotNullOfOrNull { it.text("declarantName") },
                sales = sales,
                purchases = purchases,
                vies = vies.filter { it.def.record == "VIR" }.map(::viesRow),
                callOff = vies.filter { it.def.record == "COS" }.map(::callOffRow),
                declaredCells = cells(declared),
                findings = read.values.flatMap { it.findings } + packageFindings(read, periods, numbers),
            )
        return result.copy(findings = result.findings + contentFindings(result, read))
    }

    private fun readFile(
        file: VatFileDef,
        bytes: ByteArray,
    ): ReadFile {
        val lines = bytes.toString(Charset.forName(pack.files.charset)).split("\n").map { it.removeSuffix("\r") }
        val filled = lines.dropLastWhile { it.isBlank() }
        val findings = mutableListOf<VatFinding>()
        val records =
            filled.mapIndexedNotNull { i, line ->
                val def = recordDef(file, line)
                if (def == null || line.length != def.length) {
                    findings += pack.finding(VatRules.FILE_RECORD_LENGTH, VatPlace(number = i + 1, file = file.name))
                    null
                } else {
                    readRecord(file, def, i + 1, line, findings)
                }
            }
        return ReadFile(file, records, filled.size, findings)
    }

    /** VIES records start with their section code; the other files have one kind of record. */
    private fun recordDef(
        file: VatFileDef,
        line: String,
    ): VatRecordDef? = file.records.singleOrNull() ?: file.records.firstOrNull { line.startsWith(it.record) }

    private fun readRecord(
        file: VatFileDef,
        def: VatRecordDef,
        number: Int,
        line: String,
        findings: MutableList<VatFinding>,
    ): ReadRecord {
        val starts = def.fields.runningFold(0) { at, f -> at + f.length }
        val values =
            def.fields.mapIndexed { i, f ->
                val value = runCatching { VatFields.read(f, line.substring(starts[i], starts[i] + f.length)) }
                if (value.isFailure) {
                    findings +=
                        pack.finding(VatRules.FILE_FIELD_FORMAT, VatPlace(number = number, column = f.field, file = file.name))
                }
                f.value to value.getOrNull()
            }
        return ReadRecord(def, number, values.toMap())
    }

    private fun rows(
        ledger: VatLedgerName,
        file: ReadFile?,
    ): List<VatLedgerRow> =
        file
            ?.records
            .orEmpty()
            .filterNot(::isLeftOut)
            .map { row(ledger, it) }

    /** The one empty record of a purchase ledger that was left out (ППЗДДС чл. 113, ал. 3). */
    private fun isLeftOut(record: ReadRecord): Boolean =
        record.text("documentType") == null && record.text("documentNumber") == null && (record.int("number") ?: 0) == 0

    /** Total columns are always there, so a wrong total in the file is found; other zeros are left out. */
    private fun row(
        ledger: VatLedgerName,
        record: ReadRecord,
    ): VatLedgerRow {
        val def = pack.ledger(ledger)
        val amounts =
            def.amountColumns
                .associateWith { record.amount("amount:$it") ?: ZERO }
                .filter { (column, amount) -> !amount.isZero() || column in def.totals }
        return VatLedgerRow(
            number = record.int("number") ?: 0,
            branch = record.int("branch")?.takeIf { it != 0 },
            documentType = record.text("documentType").orEmpty(),
            documentNumber = record.text("documentNumber").orEmpty(),
            documentDate = record.values["documentDate"] as? LocalDate,
            partnerId = record.text("partnerId"),
            partnerName = record.text("partnerName"),
            subject = record.text("subject"),
            operationKind = record.text("operationKind"),
            amounts = amounts,
        )
    }

    private fun viesRow(record: ReadRecord): VatViesRow =
        VatViesRow(
            number = record.int("number") ?: 0,
            partnerVatNumber = record.text("partnerVatNumber").orEmpty(),
            goods = record.amount("vies:goods") ?: ZERO,
            triangular = record.amount("vies:triangular") ?: ZERO,
            services = record.amount("vies:services") ?: ZERO,
            period = record.period("rowPeriod")?.toString(),
        )

    private fun callOffRow(record: ReadRecord): VatCallOffRow =
        VatCallOffRow(
            number = record.int("number") ?: 0,
            partnerVatNumber = record.text("partnerVatNumber").orEmpty(),
            operation = record.int("operation") ?: 0,
            replacedVatNumber = record.text("replacedVatNumber"),
            period = record.period("rowPeriod")?.toString(),
        )

    private fun cells(record: ReadRecord?): Map<String, BigDecimal> =
        if (record == null) emptyMap() else pack.returnDef.cells.associate { it.cell to (record.amount("cell:${it.cell}") ?: ZERO) }

    /** One month, one VAT number, and the three files that are always filed together. */
    private fun packageFindings(
        read: Map<VatFileContent, ReadFile>,
        periods: List<YearMonth>,
        numbers: List<String>,
    ): List<VatFinding> {
        val missing = (VatFileContent.entries - VatFileContent.VIES).filterNot { it in read }.map { VatPlace(file = pack.file(it).name) }
        val mixed = listOf(VatPlace()).filter { periods.distinct().size > 1 || numbers.distinct().size > 1 }
        return (missing + mixed).map { pack.finding(VatRules.FILE_PACKAGE, it) }
    }

    /** The rows judged by the same rules as a computed month, and the declared cells and counts against them. */
    private fun contentFindings(
        read: VatRead,
        files: Map<VatFileContent, ReadFile>,
    ): List<VatFinding> {
        val period = read.period ?: return emptyList()
        val cell33 = read.declaredCells[pack.cellOf(VatCellRole.COEFFICIENT).cell]
        val input =
            VatReturnInput(
                period = period,
                registrant =
                    VatRegistrant(
                        vatNumber = read.vatNumber.orEmpty(),
                        name = read.registrantName.orEmpty(),
                        coefficient = cell33,
                        cashAccounting = true,
                    ),
                sales = read.sales,
                purchases = read.purchases,
                vies = read.vies.takeIf { VatFileContent.VIES in files },
                callOff = read.callOff,
                options = VatReturnOptions(),
            )
        val month = calculator.compute(input)
        val viesFile = pack.file(VatFileContent.VIES).name
        val rows = month.computed.findings.filter { it.ledger != null || (it.file == viesFile && it.code in VIES_RULES) }
        val noVies = VatFileContent.VIES !in files && VatFileContent.SALES in files && month.computed.vies.required
        return rows +
            listOf(pack.finding(VatRules.VIES_REQUIRED, VatPlace(file = viesFile))).filter {
                noVies &&
                    rows.none { it.code == VatRules.VIES_REQUIRED }
            } +
            declaredFindings(read, files, month)
    }

    private fun declaredFindings(
        read: VatRead,
        files: Map<VatFileContent, ReadFile>,
        month: VatCalculation,
    ): List<VatFinding> {
        val declared = files[VatFileContent.RETURN]?.records?.firstOrNull() ?: return emptyList()
        if (VatFileContent.SALES !in files || VatFileContent.PURCHASES !in files) return emptyList()
        val recover = pack.cellOf(VatCellRole.TO_RECOVER).cell
        val sums =
            pack.returnDef.cells
                .filter { !it.entered }
                .filter { c ->
                    // the sign of the VAT to recover differs between programs (vat.yaml, verify cell_60_sign)
                    val value = read.declaredCells.getValue(c.cell).let { if (c.cell == recover) it.abs() else it }
                    value.compareTo(month.computed.cell(c.cell)) != 0
                }.map { pack.finding(VatRules.RETURN_LEDGER_SUMS, VatPlace(cell = it.cell)) }
        val counts =
            VatLedgerName.entries
                .filter { declared.int("count:$it") != files.getValue(VatFileContent.valueOf(it.name)).lines }
                .map { pack.finding(VatRules.RETURN_COUNTS, VatPlace(ledger = it)) }
        return sums + counts
    }

    private companion object {
        const val PERIOD = "period"
        const val VAT_NUMBER = "vatNumber"
        val VIES_RULES = setOf(VatRules.VIES_REQUIRED, VatRules.VIES_PARTNER_PREFIX, VatRules.VIES_TOTALS)
    }
}
