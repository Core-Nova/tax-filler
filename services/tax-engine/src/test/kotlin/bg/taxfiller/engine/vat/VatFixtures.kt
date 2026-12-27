package bg.taxfiller.engine.vat

import bg.taxfiller.engine.model.VatCapacity
import bg.taxfiller.engine.model.VatComputed
import bg.taxfiller.engine.model.VatDeclarant
import bg.taxfiller.engine.model.VatLedgerRow
import bg.taxfiller.engine.model.VatRegistrant
import bg.taxfiller.engine.model.VatReturnInput
import bg.taxfiller.engine.rules.PackPaths
import bg.taxfiller.engine.rules.vat.HomeIdentifierCheck
import bg.taxfiller.engine.rules.vat.VatCalculator
import bg.taxfiller.engine.rules.vat.VatFileContent
import bg.taxfiller.engine.rules.vat.VatFileReader
import bg.taxfiller.engine.rules.vat.VatFileWriter
import bg.taxfiller.engine.rules.vat.VatPack
import java.nio.charset.Charset
import java.time.LocalDate

/** Synthetic months for the VAT tests (TX10): made-up names, numbers that belong to nobody, the real 2026 pack. */
object VatFixtures {
    val pack: VatPack = VatPack.load(PackPaths.of(2026))

    /** The check digits are the country adapter's; here a number is good when it has them by the fixtures' own list. */
    private val knownNumbers = setOf("000000018", "000000025", "000000032")
    val identifiers = HomeIdentifierCheck { it in knownNumbers }
    val calculator = VatCalculator(pack, identifiers)
    val cp1251: Charset = Charset.forName("windows-1251")

    const val CUSTOMER = "BG000000018"
    const val SUPPLIER = "BG000000025"

    val registrant =
        VatRegistrant(
            vatNumber = "BG000000032",
            identifier = "000000032",
            name = "Пример ООД",
            address = "гр. Примерград, ул. Първа 1",
            declarant =
                VatDeclarant(
                    name = "Примерка Примерова",
                    identifier = "0000000000",
                    capacity = VatCapacity.REPRESENTATIVE,
                    town = "Примерград",
                    postCode = "1000",
                    address = "ул. Първа 1",
                ),
        )

    fun amounts(vararg pairs: Pair<String, String>) = pairs.associate { it.first to it.second.toBigDecimal() }

    fun sale(
        number: Int = 1,
        vararg columns: Pair<String, String> = arrayOf("11" to "100.00", "12" to "20.00"),
    ) = VatLedgerRow(
        number = number,
        ref = "sale-$number",
        documentType = "01",
        documentNumber = "%010d".format(100 + number),
        documentDate = LocalDate.of(2026, 3, 10),
        partnerId = CUSTOMER,
        partnerName = "Клиент Пример ЕООД",
        subject = "Стоки",
        amounts = amounts(*columns),
    )

    fun purchase(
        number: Int = 1,
        vararg columns: Pair<String, String> = arrayOf("10" to "50.00", "11" to "10.00"),
    ) = sale(number, *columns).copy(ref = "purchase-$number", documentNumber = "%010d".format(900 + number), partnerId = SUPPLIER)

    fun month(
        sales: List<VatLedgerRow> = emptyList(),
        purchases: List<VatLedgerRow> = emptyList(),
    ) = VatReturnInput(period = "2026-03", asOf = LocalDate.of(2026, 4, 2), registrant = registrant, sales = sales, purchases = purchases)

    fun compute(input: VatReturnInput): VatComputed = calculator.compute(input).computed

    /** The codes of the findings of [input], with the ledger row they are about. */
    fun codes(input: VatReturnInput): List<String> = compute(input).findings.map { it.code }

    fun files(input: VatReturnInput): Map<String, ByteArray> =
        VatFileWriter(pack).write(calculator.compute(input).checked).associate { it.name to it.content }

    fun read(files: Map<String, ByteArray>) =
        VatFileReader(pack, calculator).read(files.mapKeys { (name, _) -> VatFileContent.entries.first { pack.file(it).name == name } })

    fun lines(file: ByteArray): List<String> = file.toString(cp1251).split("\r\n").dropLast(1)
}
