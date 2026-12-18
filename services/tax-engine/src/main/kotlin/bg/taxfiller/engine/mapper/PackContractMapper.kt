package bg.taxfiller.engine.mapper

import bg.taxfiller.contracts.taxengine.PackHeader
import bg.taxfiller.contracts.taxengine.PackUi
import bg.taxfiller.engine.dto.PackHeaderResponse
import bg.taxfiller.engine.dto.PackUiResponse

/**
 * C17: the pack header and wording in the contract's generated classes (libs/contract-servers), which the generated
 * endpoint interfaces answer. Field for field: the JSON is the same as the service's own response classes give.
 */
object PackContractMapper {
    fun header(header: PackHeaderResponse): PackHeader =
        PackHeader(
            country = header.country,
            taxYear = header.taxYear,
            packVersion = header.packVersion,
            packChecksum = header.packChecksum,
            currency = header.currency,
            languages = header.languages,
            filingDeadline = header.filingDeadline,
        )

    fun ui(ui: PackUiResponse): PackUi =
        PackUi(
            country = ui.country,
            taxYear = ui.taxYear,
            packVersion = ui.packVersion,
            messages = ui.messages,
        )
}
