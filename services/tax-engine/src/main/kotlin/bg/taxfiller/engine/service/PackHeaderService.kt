package bg.taxfiller.engine.service

import bg.taxfiller.engine.dto.PackHeaderResponse
import bg.taxfiller.engine.dto.PackUiResponse
import bg.taxfiller.engine.rules.PackUi
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.JurisdictionKey
import org.springframework.stereotype.Service

/**
 * What a pack says about itself (CY05, CY18): its header (currency, languages, version, deadline; filing-service reads
 * a new case's currency here, CY06) and the country wording of the screens (`ui` of `messages.yaml`). Rule pack data only.
 */
@Service
class PackHeaderService(
    private val packs: RulePacks,
) {
    fun header(key: JurisdictionKey): PackHeaderResponse {
        val header = packs.header(key)
        return PackHeaderResponse(
            country = key.country.value,
            taxYear = key.taxYear,
            packVersion = header.version,
            packChecksum = packs.checksum(key),
            currency = header.currency.currencyCode,
            languages = header.languages,
            filingDeadline = header.filingDeadline,
        )
    }

    fun ui(key: JurisdictionKey): PackUiResponse {
        val pack = packs.jurisdictionPack(key)
        return PackUiResponse(
            country = key.country.value,
            taxYear = key.taxYear,
            packVersion = pack.header.version,
            messages = PackUi.parse(pack.read(PackUi.FILE)),
        )
    }
}
