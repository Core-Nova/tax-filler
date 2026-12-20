package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.service.ApprovalLinkNotifier
import java.time.LocalDate
import java.util.UUID

/** [ApprovalLinkNotifier] through the identity outbox, in the transaction that stores the link or the code (OP21). */
class NotifyApprovalLinkNotifier(
    channel: EmailCommandChannel,
    props: IdentityProperties,
) : ApprovalLinkNotifier {
    private val sender = EmailCommandSender(channel, props)

    override fun requestLink(
        taxpayerId: UUID,
        email: String,
        link: String,
        lastDay: LocalDate,
    ) = sender.request(LINK_TEMPLATE, taxpayerId, email, mapOf("link" to link, "date" to lastDay.toString()), LINK_REASON)

    override fun requestCode(
        taxpayerId: UUID,
        email: String,
        code: String,
    ) = sender.request(CODE_TEMPLATE, taxpayerId, email, mapOf("code" to code), CODE_REASON)

    companion object {
        const val LINK_TEMPLATE = "client_approval_request"
        const val LINK_REASON = "approval_link.sent"
        const val CODE_TEMPLATE = "approval_code"
        const val CODE_REASON = "approval_link.code"
    }
}
