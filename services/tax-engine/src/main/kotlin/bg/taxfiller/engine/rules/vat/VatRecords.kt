package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.VatLedgerName
import bg.taxfiller.engine.model.VatLedgerRow
import bg.taxfiller.engine.model.VatViesRow
import java.math.BigDecimal
import java.time.YearMonth

/** One record to write: its layout and its values by the `value` names of `vat-files.yaml`. */
class VatRecord(
    val def: VatRecordDef,
    val values: Map<String, Any?>,
    val place: VatPlace,
    /** The single empty record of a purchase ledger that a reduced registration leaves out. */
    val leftOut: Boolean = false,
)

/** The records of one file, in order. */
class VatFileRecords(
    val file: VatFileDef,
    val records: List<VatRecord>,
)

/** Turns a computed month into the records of its files (TX10); what goes where is data (`vat-files.yaml`). */
internal object VatRecords {
    /** Every plain value name a field may ask for (besides `cell:` and `amount:`). */
    val VALUES: Set<String> =
        setOf(
            "vatNumber",
            "registrantName",
            "registrantAddress",
            "period",
            "declarantName",
            "declarantId",
            "declarantTown",
            "declarantPostCode",
            "declarantAddress",
            "declarantCapacity",
            "count:SALES",
            "count:PURCHASES",
            "count:VIR",
            "count:COS",
            "branch",
            "number",
            "documentType",
            "documentNumber",
            "documentDate",
            "partnerId",
            "partnerName",
            "subject",
            "operationKind",
            "record",
            "vies:total",
            "vies:goods",
            "vies:triangular",
            "vies:services",
            "partnerVatNumber",
            "rowPeriod",
            "operation",
            "replacedVatNumber",
        )

    fun of(checked: VatChecked): List<VatFileRecords> {
        val pack = checked.pack
        val common = common(checked)
        val vies = checked.vies
        val withVies = vies.required || vies.rows.isNotEmpty() || vies.callOff.isNotEmpty()
        return listOfNotNull(
            returnFile(checked, common),
            ledgerFile(checked, VatLedgerName.SALES, VatFileContent.SALES, common),
            ledgerFile(checked, VatLedgerName.PURCHASES, VatFileContent.PURCHASES, common),
            VatFileRecords(pack.file(VatFileContent.VIES), viesRecords(checked, common)).takeIf { withVies },
        )
    }

    private fun common(checked: VatChecked): Map<String, Any?> {
        val r = checked.month.registrant
        return mapOf(
            "vatNumber" to r.vatNumber,
            "registrantName" to r.name,
            "registrantAddress" to r.address,
            "period" to checked.month.period,
            "declarantName" to r.declarant?.name,
            "declarantId" to r.declarant?.identifier,
            "declarantTown" to r.declarant?.town,
            "declarantPostCode" to r.declarant?.postCode,
            "declarantAddress" to r.declarant?.address,
            "declarantCapacity" to r.declarant?.capacity?.let { checked.pack.files.capacities[it] },
        )
    }

    private fun returnFile(
        checked: VatChecked,
        common: Map<String, Any?>,
    ): VatFileRecords {
        val file = checked.pack.file(VatFileContent.RETURN)
        val values =
            common + checked.cells.associate { "cell:${it.cell}" to it.amount } +
                checked.totals.map { (ledger, t) -> "count:$ledger" to t.rows }
        return VatFileRecords(file, listOf(VatRecord(file.records.single(), values, VatPlace(file = file.name))))
    }

    private fun ledgerFile(
        checked: VatChecked,
        ledger: VatLedgerName,
        content: VatFileContent,
        common: Map<String, Any?>,
    ): VatFileRecords {
        val file = checked.pack.file(content)
        val def = file.records.single()
        val rows =
            checked.month.rows(ledger).map {
                VatRecord(def, common + rowValues(checked, ledger, it), VatPlace(ledger, it, file = file.name))
            }
        if (ledger != VatLedgerName.PURCHASES || !checked.month.purchasesLeftOut) return VatFileRecords(file, rows)
        // ППЗДДС чл. 113, ал. 3: one record, zeros in the numeric fields and spaces in the symbolic ones
        val zeros =
            def.fields.filter { it.type == VatFieldType.NUMBER || it.type == VatFieldType.AMOUNT }.associate {
                it.value to
                    BigDecimal.ZERO
            }
        return VatFileRecords(file, listOf(VatRecord(def, zeros, VatPlace(ledger, file = file.name), leftOut = true)))
    }

    private fun rowValues(
        checked: VatChecked,
        ledger: VatLedgerName,
        row: VatLedgerRow,
    ): Map<String, Any?> =
        mapOf(
            "branch" to (row.branch ?: 0),
            "number" to row.number,
            "documentType" to row.documentType,
            "documentNumber" to row.documentNumber.trim(),
            "documentDate" to row.documentDate,
            "partnerId" to row.partnerId,
            "partnerName" to row.partnerName,
            "subject" to row.subject,
            "operationKind" to row.operationKind,
        ) +
            checked.pack
                .ledger(ledger)
                .amountColumns
                .associate { "amount:$it" to row.amount(it) }

    private fun viesRecords(
        checked: VatChecked,
        common: Map<String, Any?>,
    ): List<VatRecord> {
        val file = checked.pack.file(VatFileContent.VIES)
        val vies = checked.vies
        val values =
            common +
                mapOf(
                    "count:VIR" to vies.rows.size,
                    "count:COS" to vies.callOff.size,
                    "vies:total" to vies.total,
                    "vies:goods" to vies.goods,
                )
        val place = VatPlace(file = file.name)
        val sections = file.records.associateBy { it.record }
        val head = listOf("VHR", "VDR", "VTR") + listOf("TTR").filter { vies.rows.isNotEmpty() || vies.callOff.isEmpty() }
        val partners =
            vies.rows.map {
                VatRecord(
                    sections.getValue("VIR"),
                    viesRow(checked.month.period, it),
                    place.copy(number = it.number),
                )
            }
        val stock =
            vies.callOff.map {
                val row =
                    mapOf(
                        "number" to it.number,
                        "partnerVatNumber" to it.partnerVatNumber,
                        "operation" to it.operation,
                        "replacedVatNumber" to it.replacedVatNumber,
                        "rowPeriod" to it.period?.let(YearMonth::parse),
                    )
                VatRecord(sections.getValue("COS"), row, place.copy(number = it.number))
            }
        val stockHead = listOf("CHR").filter { vies.callOff.isNotEmpty() }
        return (
            head.map { VatRecord(sections.getValue(it), values, place) } + partners +
                stockHead.map { VatRecord(sections.getValue(it), values, place) } + stock
        ).map { VatRecord(it.def, it.values + ("record" to it.def.record), it.place) }
    }

    /** The period of a line is written only when it is another month than the declared one. */
    private fun viesRow(
        period: YearMonth,
        row: VatViesRow,
    ): Map<String, Any?> =
        mapOf(
            "number" to row.number,
            "partnerVatNumber" to row.partnerVatNumber,
            "vies:goods" to row.goods,
            "vies:triangular" to row.triangular,
            "vies:services" to row.services,
            "rowPeriod" to row.period?.let(YearMonth::parse)?.takeIf { it != period },
        )
}
