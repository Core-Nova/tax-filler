package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.entity.NoticeRecipientEntity
import bg.taxfiller.identity.service.LegalChangeNotifier
import bg.taxfiller.messaging.CommandPublisher
import bg.taxfiller.messaging.EmailRecipient
import bg.taxfiller.messaging.EmailRequested
import bg.taxfiller.messaging.NotifyContract
import com.fasterxml.jackson.databind.ObjectMapper
import java.security.MessageDigest
import java.time.LocalDate
import java.util.HexFormat

/**
 * Publishes `notify.email.requested` with template `terms_changed` (V07): `date` the day the version applies from, `link`
 * the text in the web app (`/legal/<document>`) and (V16) `close_link`, the account page (`/account`) where the account
 * is deleted, which ends the contract. One wording for a material version and one that is not. The message id is derived from document, version and account, so a
 * request sent again (a run that published but could not commit) is dropped by notification-service's message log.
 */
class NotifyLegalChangeNotifier(
    private val publisher: CommandPublisher,
    private val json: ObjectMapper,
    private val props: IdentityProperties,
) : LegalChangeNotifier {
    override fun newVersion(
        recipient: NoticeRecipientEntity,
        document: String,
        version: String,
        effective: LocalDate,
    ) {
        val command =
            EmailRequested(
                messageId = messageId(recipient, document, version),
                template = TEMPLATE,
                locale = props.defaultLocale,
                recipient = EmailRecipient(recipient.userId, recipient.email),
                params =
                    mapOf(
                        "date" to effective.toString(),
                        "link" to "${props.publicBaseUrl}$LEGAL_PATH/$document",
                        "close_link" to "${props.publicBaseUrl}$ACCOUNT_PATH",
                    ),
                reason = REASON,
            )
        publisher.publish(NotifyContract.EMAIL_REQUESTED, command.messageId, json.writeValueAsBytes(command))
    }

    companion object {
        const val TEMPLATE = "terms_changed"
        const val REASON = "legal.terms_changed"
        const val LEGAL_PATH = "/legal"

        /** V16: the web app's account page, where the account is deleted, which ends the contract. */
        const val ACCOUNT_PATH = "/account"

        /** `terms_changed-` and 32 hex characters of SHA-256 over document, version and account id. */
        fun messageId(
            recipient: NoticeRecipientEntity,
            document: String,
            version: String,
        ): String {
            val digest = MessageDigest.getInstance("SHA-256").digest("$document|$version|${recipient.userId}".toByteArray())
            return "$TEMPLATE-${HexFormat.of().formatHex(digest).take(HEX_CHARS)}"
        }

        private const val HEX_CHARS = 32
    }
}
