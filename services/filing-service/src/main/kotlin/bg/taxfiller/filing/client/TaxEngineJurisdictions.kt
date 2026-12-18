package bg.taxfiller.filing.client

import bg.taxfiller.contracts.taxengine.Jurisdiction
import bg.taxfiller.contracts.taxengine.JurisdictionsDefault
import bg.taxfiller.contracts.taxengine.ListJurisdictionsApi
import bg.taxfiller.filing.EngineUnavailableException
import bg.taxfiller.filing.model.EngineJurisdiction
import bg.taxfiller.filing.model.JurisdictionList
import bg.taxfiller.filing.model.JurisdictionSource
import bg.taxfiller.filing.model.RegisteredJurisdiction
import org.springframework.web.client.RestClientException

/**
 * [JurisdictionSource] over tax-engine's `GET /v1/jurisdictions` (CY07; the generated [ListJurisdictionsApi], F02), called
 * with the caller's token (rule pack data only; nothing of the user is sent). An unreachable engine, an error status or a
 * body that is not of the contract's shape (no list included) is [EngineUnavailableException]; entries with a malformed
 * country, version or currency are left out.
 */
class TaxEngineJurisdictions(
    private val engine: ListJurisdictionsApi,
) : JurisdictionSource {
    override fun list(
        subject: String,
        bearerToken: String,
    ): JurisdictionList {
        val answer =
            try {
                engine.listJurisdictions(bearerToken)
            } catch (e: RestClientException) {
                throw EngineUnavailableException(e)
            }
        return JurisdictionList(answer.jurisdictions.mapNotNull(::entry), answer.default?.let(::reference))
    }

    private fun entry(row: Jurisdiction): RegisteredJurisdiction? {
        if (!COUNTRY.matches(row.country) || row.packVersion.isBlank() || !CURRENCY.matches(row.currency)) return null
        return RegisteredJurisdiction(row.country, row.taxYear, row.packVersion, row.status, row.currency)
    }

    private fun reference(row: JurisdictionsDefault): EngineJurisdiction? =
        if (COUNTRY.matches(row.country)) EngineJurisdiction(row.country, row.taxYear) else null

    private companion object {
        val COUNTRY = Regex("[A-Z]{2}")
        val CURRENCY = Regex("[A-Z]{3}")
    }
}
