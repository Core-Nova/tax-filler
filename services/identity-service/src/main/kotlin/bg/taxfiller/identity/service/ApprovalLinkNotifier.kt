package bg.taxfiller.identity.service

import java.time.LocalDate
import java.util.UUID

/**
 * Asks notification-service for the two mails of an approval link (AC07): the link to the managed client's contact
 * address (template `client_approval_request`, params `link` and `date`, the last day it works) and the code that the
 * page asks for (template `approval_code`, param `code`). Both are filed under the managed taxpayer's id: the client has
 * no account, and the mails concern the taxpayer's own return. The address is used to deliver only.
 */
interface ApprovalLinkNotifier {
    fun requestLink(
        taxpayerId: UUID,
        email: String,
        link: String,
        lastDay: LocalDate,
    )

    fun requestCode(
        taxpayerId: UUID,
        email: String,
        code: String,
    )
}
