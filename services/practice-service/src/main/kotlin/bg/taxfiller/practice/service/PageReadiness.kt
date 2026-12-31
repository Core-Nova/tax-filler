package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.FirmDetailsIncompleteException
import bg.taxfiller.practice.model.FirmLegalDetails
import bg.taxfiller.practice.model.PublicPage
import bg.taxfiller.practice.repository.LegalDetailsStore
import java.net.URI
import java.net.URISyntaxException
import java.util.UUID

/**
 * What a public page needs before anyone may read it (V47): the firm's complete legal details (ЗЕТ чл. 4, ал. 1
 * `[verify]`) and its own privacy information (GDPR Art. 13). Call in a transaction bound to the firm.
 */
class PageReadiness(
    private val details: LegalDetailsStore,
) {
    fun trader(firmId: UUID): FirmLegalDetails = details.find(firmId)

    /** `privacy` and `firm.<detail>` for each legal detail that is not set. */
    fun missing(
        firmId: UUID,
        page: PublicPage,
    ): List<String> = listOfNotNull(PRIVACY.takeIf { !page.hasPrivacy }) + trader(firmId).missing().map { "firm.$it" }

    fun serves(
        firmId: UUID,
        page: PublicPage,
    ): Boolean = page.enabled && missing(firmId, page).isEmpty()

    /** 409 `firm_details_incomplete` while a legal detail is missing. */
    fun requireDetails(firmId: UUID) {
        val missing = trader(firmId).missing()
        if (missing.isNotEmpty()) throw FirmDetailsIncompleteException(missing)
    }

    companion object {
        private const val PRIVACY = "privacy"
        private const val HTTPS = "https://"

        /** An absolute https address with a host and no user part, written in lower-case scheme as it is stored. */
        fun isHttps(url: String): Boolean {
            val uri =
                try {
                    URI(url)
                } catch (_: URISyntaxException) {
                    return false
                }
            return url.startsWith(HTTPS) && !uri.host.isNullOrBlank() && uri.userInfo == null
        }
    }
}
