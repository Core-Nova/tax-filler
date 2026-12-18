package bg.taxfiller.identity.model

import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Instant
import java.util.Base64
import java.util.UUID

/**
 * Where an approval link stands (AC07, table `approval_link`): [OPEN] waits for the client, [USED] the code was right and
 * the approval token went out once, [REVOKED] replaced by a newer link for the case, [LOCKED] too many wrong codes. Expiry
 * is a time, not a status.
 */
enum class ApprovalLinkStatus(
    val code: String,
) {
    OPEN("open"),
    USED("used"),
    REVOKED("revoked"),
    LOCKED("locked"),
    ;

    companion object {
        fun of(code: String): ApprovalLinkStatus = entries.first { it.code == code }
    }
}

/**
 * The one preparation a link is bound to: the case, its version (every data change bumps it) and the preparation the
 * accountant made of that version (submission-service, optional). filing-service checks the case and version again
 * when the client decides, so a link of a changed return can never approve it.
 */
data class ApprovalBinding(
    val caseId: UUID,
    val caseVersion: Int,
    val preparationId: UUID?,
)

/** A link to ask for: the workspace and managed client it belongs to, and the binding. */
data class ApprovalLinkRequest(
    val workspaceId: UUID,
    val taxpayerId: UUID,
    val binding: ApprovalBinding,
)

/** A link as the workspace sees it: ids, the binding, the status and its times. Never the token or the address. */
data class ApprovalLinkView(
    val id: UUID,
    val taxpayerId: UUID,
    val binding: ApprovalBinding,
    val status: ApprovalLinkStatus,
    val expiresAt: Instant,
    val createdAt: Instant,
    val usedAt: Instant?,
)

/** What the link page may show before the code: whether a code is out and until when the link works. */
data class ApprovalLinkState(
    val expiresAt: Instant,
    val codeSent: Boolean,
)

/** The approval token issued once the code was right (AC07): a short JWT for filing-service only. */
data class ApprovalToken(
    val token: String,
    val expiresAt: Instant,
)

/**
 * The link token: 16 bytes of the link id and 32 random bytes (256 bits), base64url without padding (64 characters).
 * The id finds the row; the random part is stored only as SHA-256 and compared in constant time, so a lookup never
 * leaks by timing which hashes exist. Parsing refuses anything of another shape before a database is asked.
 */
object ApprovalLinkTokens {
    private val random = SecureRandom()
    private const val ID_BYTES = 16
    private const val SECRET_BYTES = 32
    private const val TOKEN_LENGTH = 64

    /** A new token for [id]: the text to mail and the hash to store. */
    fun generate(id: UUID): Pair<String, String> {
        val secret = ByteArray(SECRET_BYTES).also(random::nextBytes)
        val bytes = java.nio.ByteBuffer.allocate(ID_BYTES + SECRET_BYTES)
        bytes.putLong(id.mostSignificantBits).putLong(id.leastSignificantBits).put(secret)
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes.array()) to hash(secret)
    }

    /** The link id and the secret's hash of [token]; null for anything not shaped like one of ours. */
    fun parse(token: String): Pair<UUID, String>? {
        if (token.length != TOKEN_LENGTH || !SHAPE.matches(token)) return null
        val bytes = runCatching { Base64.getUrlDecoder().decode(token) }.getOrNull() ?: return null
        if (bytes.size != ID_BYTES + SECRET_BYTES) return null
        val buffer = java.nio.ByteBuffer.wrap(bytes)
        val id = UUID(buffer.long, buffer.long)
        return id to hash(bytes.copyOfRange(ID_BYTES, bytes.size))
    }

    /** Constant-time comparison of two stored-form hashes. */
    fun sameHash(
        a: String,
        b: String,
    ): Boolean = MessageDigest.isEqual(a.toByteArray(), b.toByteArray())

    private fun hash(secret: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(secret).joinToString("") { "%02x".format(it) }

    private val SHAPE = Regex("^[A-Za-z0-9_-]+$")
}

/** The 6-digit code mailed when the link page opens (AC07): random, stored as SHA-256, compared in constant time. */
object ApprovalCodes {
    private val random = SecureRandom()
    private const val BOUND = 1_000_000

    fun generate(): String = "%06d".format(random.nextInt(BOUND))

    fun hash(code: String): String = OneTimeTokens.hash("approval-code:$code")

    fun matches(
        code: String,
        storedHash: String,
    ): Boolean = CODE.matches(code) && ApprovalLinkTokens.sameHash(hash(code), storedHash)

    private val CODE = Regex("^[0-9]{6}$")
}
