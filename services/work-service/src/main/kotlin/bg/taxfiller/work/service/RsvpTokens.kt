package bg.taxfiller.work.service

import bg.taxfiller.work.model.Response
import com.fasterxml.jackson.databind.ObjectMapper
import java.security.MessageDigest
import java.time.Clock
import java.time.Instant
import java.util.Base64
import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * What a one-click answer link says: which meeting and which invited account, the answer, the meeting's [sequence] it was
 * made for (a later change makes it stale), when it ends and its own id (single use).
 */
data class RsvpClaims(
    val firmId: UUID,
    val meetingId: UUID,
    val accountId: String,
    val response: Response,
    val sequence: Int,
    val expiresAt: Instant,
    val tokenId: UUID,
)

/** What checking a token found. */
sealed interface RsvpCheck {
    data class Valid(
        val claims: RsvpClaims,
    ) : RsvpCheck

    /** Genuine but past its end: the claims say what it was for. */
    data class Expired(
        val claims: RsvpClaims,
    ) : RsvpCheck

    /** Not a token of ours: malformed, unknown key or a wrong signature. */
    data object Invalid : RsvpCheck
}

/** The signing keys: [active] signs, every key in [keys] (id to secret) still verifies, so a key can be rotated without breaking links in mail. */
data class RsvpKeys(
    val active: String,
    val keys: Map<String, String>,
) {
    val usable: Boolean get() = active in keys

    companion object {
        val NONE = RsvpKeys("", emptyMap())

        /** `id:secret,id2:secret2`: the first is the active key. A secret shorter than 16 characters is ignored. */
        fun parse(text: String): RsvpKeys {
            val pairs =
                text
                    .split(',')
                    .map { it.trim() }
                    .filter { ':' in it }
                    .map { it.substringBefore(':') to it.substringAfter(':') }
                    .filter { it.first.isNotEmpty() && it.second.length >= MIN_SECRET }
            return if (pairs.isEmpty()) NONE else RsvpKeys(pairs.first().first, pairs.toMap())
        }

        private const val MIN_SECRET = 16
    }
}

/**
 * Signs and checks the one-click answer links of meeting invitations (AF16): `base64url(claims).base64url(HMAC-SHA256)`,
 * signed with the active key of a rotatable set, bound to one meeting and one invited account and expiring. The
 * signature covers the key id and the claims; the compare is constant-time.
 */
class RsvpTokens(
    private val keys: RsvpKeys,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    val available: Boolean get() = keys.usable

    fun issue(claims: RsvpClaims): String {
        check(keys.usable) { "no signing key" }
        val body =
            json.writeValueAsBytes(
                mapOf(
                    "k" to keys.active,
                    "f" to claims.firmId.toString(),
                    "m" to claims.meetingId.toString(),
                    "a" to claims.accountId,
                    "r" to claims.response.code,
                    "s" to claims.sequence,
                    "e" to claims.expiresAt.epochSecond,
                    "j" to claims.tokenId.toString(),
                ),
            )
        val payload = ENCODER.encodeToString(body)
        return payload + "." + ENCODER.encodeToString(mac(keys.keys.getValue(keys.active), payload))
    }

    fun check(token: String): RsvpCheck {
        val (payload, signature) = token.split('.').takeIf { it.size == 2 && token.length <= MAX_TOKEN } ?: return RsvpCheck.Invalid
        val node = runCatching { json.readTree(DECODER.decode(payload)) }.getOrNull() ?: return RsvpCheck.Invalid
        val secret = keys.keys[node.path("k").asText()] ?: return RsvpCheck.Invalid
        val given = runCatching { DECODER.decode(signature) }.getOrNull() ?: return RsvpCheck.Invalid
        if (!MessageDigest.isEqual(mac(secret, payload), given)) return RsvpCheck.Invalid
        val claims = runCatching { claimsOf(node) }.getOrNull() ?: return RsvpCheck.Invalid
        return if (clock.instant().isAfter(claims.expiresAt)) RsvpCheck.Expired(claims) else RsvpCheck.Valid(claims)
    }

    private fun claimsOf(node: com.fasterxml.jackson.databind.JsonNode): RsvpClaims =
        RsvpClaims(
            UUID.fromString(node.path("f").asText()),
            UUID.fromString(node.path("m").asText()),
            node.path("a").asText().also { require(it.isNotEmpty()) },
            requireNotNull(Response.fromCode(node.path("r").asText())),
            node.path("s").asInt(),
            Instant.ofEpochSecond(node.path("e").asLong()),
            UUID.fromString(node.path("j").asText()),
        )

    private fun mac(
        secret: String,
        payload: String,
    ): ByteArray =
        Mac.getInstance(ALGORITHM).run {
            init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), ALGORITHM))
            doFinal(payload.toByteArray(Charsets.UTF_8))
        }

    private companion object {
        const val ALGORITHM = "HmacSHA256"
        const val MAX_TOKEN = 1024
        val ENCODER: Base64.Encoder = Base64.getUrlEncoder().withoutPadding()
        val DECODER: Base64.Decoder = Base64.getUrlDecoder()
    }
}
