package bg.taxfiller.identity.model

import java.time.Instant
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** RFC 4648 base32 without padding, the alphabet authenticator apps expect in an otpauth secret. */
object Base32 {
    private const val ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

    fun encode(bytes: ByteArray): String {
        val out = StringBuilder()
        var buffer = 0
        var bits = 0
        for (b in bytes) {
            buffer = (buffer shl 8) or (b.toInt() and 0xff)
            bits += 8
            while (bits >= 5) {
                out.append(ALPHABET[(buffer shr (bits - 5)) and 31])
                bits -= 5
            }
        }
        if (bits > 0) out.append(ALPHABET[(buffer shl (5 - bits)) and 31])
        return out.toString()
    }

    fun decode(text: String): ByteArray {
        val out = java.io.ByteArrayOutputStream()
        var buffer = 0
        var bits = 0
        for (c in text.uppercase().filter { it != '=' && it != ' ' }) {
            val value = ALPHABET.indexOf(c)
            require(value >= 0) { "not base32" }
            buffer = (buffer shl 5) or value
            bits += 5
            if (bits >= 8) {
                out.write((buffer shr (bits - 8)) and 0xff)
                bits -= 8
            }
        }
        return out.toByteArray()
    }
}

/** TOTP as in RFC 6238 with the defaults every authenticator app uses: HMAC-SHA1, 30 s steps, 6 digits. */
object Totp {
    const val STEP_SECONDS = 30L
    const val DIGITS = 6
    private const val MODULO = 1_000_000

    fun stepAt(instant: Instant): Long = Math.floorDiv(instant.epochSecond, STEP_SECONDS)

    /** The code for time step [step], zero-padded to [DIGITS] digits. */
    fun code(
        secret: ByteArray,
        step: Long,
    ): String {
        val mac = Mac.getInstance("HmacSHA1")
        mac.init(SecretKeySpec(secret, "HmacSHA1"))
        val counter = ByteArray(8) { i -> (step shr (8 * (7 - i))).toByte() }
        val hash = mac.doFinal(counter)
        val offset = hash[hash.size - 1].toInt() and 0x0f
        val binary =
            ((hash[offset].toInt() and 0x7f) shl 24) or
                ((hash[offset + 1].toInt() and 0xff) shl 16) or
                ((hash[offset + 2].toInt() and 0xff) shl 8) or
                (hash[offset + 3].toInt() and 0xff)
        return (binary % MODULO).toString().padStart(DIGITS, '0')
    }
}
