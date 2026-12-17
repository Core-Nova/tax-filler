package bg.taxfiller.submission.render

import bg.taxfiller.jurisdiction.CountryCode
import bg.taxfiller.jurisdiction.FormPrintException
import bg.taxfiller.jurisdiction.FormPrinter
import bg.taxfiller.jurisdiction.JurisdictionConfigurationException
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionNotSupportedException
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.jurisdiction.PrintRequest
import bg.taxfiller.submission.client.PackSource
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.submission.model.RenderedForm
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper

/**
 * Prints a preparation through the form printer of its jurisdiction's adapter (`JurisdictionRegistry`, CY15), with the
 * texts of that jurisdiction's pack ([PackSource]). A preparation does not record its country yet, so it is
 * [country] (configuration) until preparations carry one. An unsupported jurisdiction, a pack without the texts or a
 * failed print is [RenderFailedException].
 */
class JurisdictionFormRenderer(
    private val registry: JurisdictionRegistry,
    private val packs: PackSource,
    private val country: CountryCode,
    private val creator: String = "taxfiller submission-service",
) : FormPdfRenderer {
    override fun detailSources(preparation: Preparation): Set<String> =
        guarded { printer(preparation).detailSources(snapshot(preparation)) }

    override fun render(
        preparation: Preparation,
        details: Map<String, Map<String, Any?>>,
    ): RenderedForm =
        guarded {
            val key = key(preparation)
            val request =
                PrintRequest(
                    jurisdiction = key,
                    documentId = preparation.id.toString(),
                    caseVersion = preparation.caseVersion,
                    packVersion = preparation.rulePackVersion,
                    currency = preparation.currency,
                    createdAt = preparation.createdAt,
                    snapshotSha256 = preparation.snapshotSha256,
                    snapshot = snapshot(preparation),
                    details = details,
                    creator = creator,
                )
            val printed = registry.formPrinter(key).print(packs.current(key), request)
            RenderedForm(printed.bytes, printed.fileName)
        }

    private fun key(preparation: Preparation) = JurisdictionKey(country, preparation.taxYear)

    private fun printer(preparation: Preparation): FormPrinter = registry.formPrinter(key(preparation))

    private fun snapshot(preparation: Preparation): Map<String, Any?> = MAPPER.convertValue(preparation.snapshot, MAP_TYPE)

    private fun <T> guarded(block: () -> T): T =
        try {
            block()
        } catch (e: FormPrintException) {
            throw RenderFailedException(e)
        } catch (e: JurisdictionNotSupportedException) {
            throw RenderFailedException(e)
        } catch (e: JurisdictionConfigurationException) {
            throw RenderFailedException(e)
        } catch (e: IllegalArgumentException) {
            throw RenderFailedException(e)
        }

    private companion object {
        val MAPPER = ObjectMapper()
        val MAP_TYPE = object : TypeReference<Map<String, Any?>>() {}
    }
}
