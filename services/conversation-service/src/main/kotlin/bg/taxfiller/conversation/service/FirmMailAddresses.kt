package bg.taxfiller.conversation.service

import bg.taxfiller.conversation.model.BodyCipher
import bg.taxfiller.conversation.model.FirmMailSettings
import bg.taxfiller.conversation.repository.FirmMailStore
import java.security.MessageDigest
import java.time.Instant
import java.util.HexFormat
import java.util.UUID

/** A recipient address on our mail domain, split: the firm's local part and, for a reply address, the thread token. */
data class FirmRecipient(
    val localPart: String,
    val replyToken: String?,
)

/**
 * The firm addresses on our mail domain (AF14): `<localPart>@<domain>` and the per-thread reply address
 * `<localPart>+r-<token>@<domain>`. The token is a keyed HMAC of firm and thread under the body key (24 hex
 * characters, 96 bits), so it is the same for every reply in a thread and guesses lead nowhere; only its SHA-256 is
 * stored (`reply_token`), as for mailbox tokens. After a key rotation a thread gets a second token; both keep working.
 */
class FirmMailAddresses(
    private val cipher: BodyCipher,
    private val store: FirmMailStore,
    private val domain: String,
) {
    /** The reply address of [threadId] (recorded on first use, in the caller's firm transaction). */
    fun replyAddress(
        settings: FirmMailSettings,
        threadId: UUID,
        now: Instant,
    ): String {
        val token = cipher.index("reply:${settings.firmId}:$threadId").take(TOKEN_LENGTH)
        store.addReplyToken(hashOf(token), settings.firmId, threadId, now)
        return "${settings.localPart}+r-$token@$domain"
    }

    /** [address] split into local part and reply token when it is on our domain, else null. */
    fun recipient(address: String): FirmRecipient? {
        val at = address.lastIndexOf('@')
        if (at <= 0 || !address.substring(at + 1).equals(domain, ignoreCase = true)) return null
        val local = address.substring(0, at).lowercase()
        val plus = local.indexOf('+')
        if (plus < 0) return FirmRecipient(local, null)
        val tag = local.substring(plus + 1)
        val token = tag.removePrefix(REPLY_TAG).takeIf { tag.startsWith(REPLY_TAG) && TOKEN.matches(it) }
        return FirmRecipient(local.substring(0, plus), token)
    }

    /** The domain part of [address], lower case (for custom domains). */
    fun domainOf(address: String): String = address.substringAfterLast('@').lowercase()

    companion object {
        private const val TOKEN_LENGTH = 24
        private const val REPLY_TAG = "r-"
        private val TOKEN = Regex("^[0-9a-f]{24}$")

        fun hashOf(token: String): String =
            HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.toByteArray(Charsets.UTF_8)))
    }
}
