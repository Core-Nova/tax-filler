package bg.taxfiller.jurisdictions.bg.y2026

import bg.taxfiller.jurisdiction.CalculationInput
import bg.taxfiller.jurisdiction.CalculationResult
import bg.taxfiller.jurisdiction.EstimateRequest
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.MissingItem
import bg.taxfiller.jurisdiction.PackParameter
import bg.taxfiller.jurisdiction.TaxCalculator
import bg.taxfiller.jurisdictions.bg.PackFacts
import bg.taxfiller.jurisdictions.bg.ParameterSet
import bg.taxfiller.jurisdictions.bg.form.FormModel
import bg.taxfiller.jurisdictions.bg.model.Neutral
import java.time.LocalDate
import java.util.concurrent.ConcurrentHashMap

/**
 * The Bulgarian calculator of tax year 2026 behind the country-neutral [TaxCalculator] (CY04). It reads the pack's
 * `parameters.yaml`, `messages.yaml` and `form.yaml` once per pack (by checksum), runs [Calculator2026] and returns its
 * full result as the computation's `document`, so the engine's response stays the same JSON as before the move.
 */
class Bg2026Calculator : TaxCalculator {
    private val byChecksum = ConcurrentHashMap<String, Calculator2026>()

    override fun calculate(
        pack: JurisdictionPack,
        input: CalculationInput,
    ): CalculationResult {
        val calculation = calculatorOf(pack).calculate(input)
        return CalculationResult(
            Neutral.computation(pack, calculation.computation),
            calculation.missingDetails.map(Neutral::missing),
        )
    }

    override fun estimate(
        pack: JurisdictionPack,
        request: EstimateRequest,
    ): CalculationInput = calculatorOf(pack).estimateCase(request)

    override fun missing(
        pack: JurisdictionPack,
        input: CalculationInput,
    ): List<MissingItem> = calculate(pack, input).missingDetails

    override fun parameter(
        pack: JurisdictionPack,
        key: String,
        on: LocalDate?,
    ): PackParameter? = calculatorOf(pack).parameters.find(key, on)?.let { PackParameter(it.key, it.value, it.provisional) }

    /**
     * The calculator of [pack], built on first use and kept (a published pack never changes). A pack whose files are
     * missing or malformed fails here with the reason; the engine asks for an estimate case at start (EngineWarmUp), so a bad pack stops it.
     */
    fun calculatorOf(pack: JurisdictionPack): Calculator2026 =
        byChecksum.computeIfAbsent(pack.checksum) {
            val facts = PackFacts.of(pack)
            Calculator2026(
                ParameterSet.parse(file(pack, ParameterSet.FILE)),
                facts,
                Messages2026.parse(file(pack, Messages2026.FILE)),
                FormModel.load(file(pack, FormModel.FILE), facts.taxYear),
            )
        }

    private fun file(
        pack: JurisdictionPack,
        name: String,
    ): ByteArray = pack.read(name) ?: throw IllegalArgumentException("pack ${pack.header.key} has no $name")
}
