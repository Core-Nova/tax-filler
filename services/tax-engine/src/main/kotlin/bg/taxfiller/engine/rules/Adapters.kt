package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.EstimateRequest
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionPack
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.jurisdiction.TaxCalculator
import bg.taxfiller.web.NotFoundException
import jakarta.annotation.PostConstruct
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.time.LocalDate

/** The calculator of a jurisdiction together with the pack it computes with. */
data class PackCalculator(
    val calculator: TaxCalculator,
    val pack: JurisdictionPack,
)

/**
 * The engine's only way to a country adapter (CY04): the [JurisdictionRegistry] plus the rule packs. Services ask for
 * the calculator of a jurisdiction; no service names an adapter or a tax year.
 */
@Component
class Adapters(
    private val registry: JurisdictionRegistry,
    private val packs: RulePacks,
) {
    /**
     * The calculator of [key] with its pack. A jurisdiction no adapter serves is a clean 404 `year_not_supported`
     * (checked before the pack, as the year-only API always did); an adapter that does not satisfy the pack's
     * `adapter:` requirement is a deployment error.
     */
    fun calculator(key: JurisdictionKey): PackCalculator {
        if (!registry.supports(key)) throw NotFoundException("year_not_supported")
        val pack = packs.jurisdictionPack(key)
        return PackCalculator(registry.moduleFor(pack.header).calculator(key.taxYear), pack)
    }

    /**
     * At start, every pack an adapter of this engine serves is handed to its adapter once (it reads and checks the
     * files only it uses: parameters, messages, form), so a bad pack or a pack asking for another adapter version stops
     * the service. Packs of countries this engine does not serve are skipped.
     */
    @PostConstruct
    fun checkAtStart() {
        packs.keys().filter { registry.supports(it) }.forEach { key ->
            val served = calculator(key)
            served.calculator.estimate(served.pack, EstimateRequest())
            if (PaymentPack.exists(key)) checkPaymentParameters(key, served)
            if (ObligationPack.exists(key)) checkObligationParameters(key, served)
            val module = registry.module(key)
            log.info("rule pack {} served by adapter {}@{}", key, module.adapterId, module.version)
        }
    }

    /** AF60: the parameters a payment discount names are in the pack's `parameters.yaml` (read by the adapter). */
    private fun checkPaymentParameters(
        key: JurisdictionKey,
        served: PackCalculator,
    ) {
        val discount = packs.payment(key).annualReturn.discount ?: return
        listOfNotNull(discount.rate, discount.cap).forEach { name ->
            requireNotNull(served.calculator.parameter(served.pack, name, null)?.value) {
                "payment.yaml of $key: discount parameter $name has no value in parameters.yaml"
            }
        }
    }

    /** TX03: the parameters the obligations show are in the pack's `parameters.yaml`. */
    private fun checkObligationParameters(
        key: JurisdictionKey,
        served: PackCalculator,
    ) = packs.obligations(key).amounts.mapNotNull { it.parameter }.forEach { name ->
        requireNotNull(served.calculator.parameter(served.pack, name, LocalDate.of(key.taxYear, 1, 1))?.value) {
            "${ObligationPack.FILE} of $key: parameter $name has no value in parameters.yaml"
        }
    }

    private companion object {
        val log = LoggerFactory.getLogger(Adapters::class.java)
    }
}
