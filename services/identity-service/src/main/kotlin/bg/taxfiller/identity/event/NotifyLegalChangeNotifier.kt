package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.entity.NoticeRecipientEntity
import bg.taxfiller.identity.model.LegalDocument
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
 * is deleted, which ends the contract. One wording for a material version and one that is not. V46: a new version of the
 * accountant terms or the data processing addendum goes with template `accountant_terms_changed` (`date`, `link`). The message id is derived from document, version and account, so a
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
                template = templateOf(document),
                locale = props.defaultLocale,
                recipient = EmailRecipient(recipient.userId, recipient.email),
                params = params(document, effective),
                reason = REASON,
            )
        publisher.publish(NotifyContract.EMAIL_REQUESTED, command.messageId, json.writeValueAsBytes(command))
    }

    /** The accountant template has no `close_link`: a firm ends its contract as its terms say, not by deleting an account. */
    private fun params(
        document: String,
        effective: LocalDate,
    ): Map<String, String> {
        val shared = mapOf("date" to effective.toString(), "link" to "${props.publicBaseUrl}$LEGAL_PATH/$document")
        return if (templateOf(document) == TEMPLATE) shared + ("close_link" to "${props.publicBaseUrl}$ACCOUNT_PATH") else shared
    }

    companion object {
        const val TEMPLATE = "terms_changed"

        /** V46: the wording for partners and accountants: the consumer's three choices of `terms_changed` are not theirs. */
        const val ACCOUNTANT_TEMPLATE = "accountant_terms_changed"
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
            return "${templateOf(document)}-${HexFormat.of().formatHex(digest).take(HEX_CHARS)}"
        }

        private fun templateOf(document: String): String =
            if (document in LegalDocument.ACCOUNTANT_DOCUMENTS) ACCOUNTANT_TEMPLATE else TEMPLATE

        private const val HEX_CHARS = 32
    }
}
