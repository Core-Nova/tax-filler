package bg.taxfiller.identity.service

import java.util.UUID
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Keyed hashes for phone verification (AF21). A phone number or a six-digit code has too few possible values for a plain
 * hash to hide it, so both are HMAC-SHA256 under a server key: [index] finds the codes sent to one number (the
 * per-number throttle) without storing it, [codeHash] binds a code to its row so a hash is useless anywhere else.
 */
interface PhoneHasher {
    fun index(number: String): String

    fun codeHash(
        verificationId: UUID,
        code: String,
    ): String
}

/** HMAC-SHA256 under [key]; the key is derived in config from the MFA key material, never logged. */
class HmacPhoneHasher(
    key: ByteArray,
) : PhoneHasher {
    private val spec = SecretKeySpec(key, ALGORITHM)

    override fun index(number: String): String = hex("number:$number")

    override fun codeHash(
        verificationId: UUID,
        code: String,
    ): String = hex("code:$verificationId:$code")

    private fun hex(value: String): String {
        val mac = Mac.getInstance(ALGORITHM)
        mac.init(spec)
        return mac.doFinal(value.toByteArray()).joinToString("") { "%02x".format(it) }
    }

    companion object {
        private const val ALGORITHM = "HmacSHA256"
        private const val PURPOSE = "taxfiller-phone-hash-v1"

        /**
         * The hasher under a key derived from [material] (the active MFA key, or the MFA passphrase without a key list), so
         * no new secret is needed. A key rotation changes the hashes: open codes stop working and the throttle counts start
         * again, which a code of ten minutes and a day's limit can bear.
         */
        fun derivedFrom(material: ByteArray): HmacPhoneHasher {
            val mac = Mac.getInstance(ALGORITHM)
            mac.init(SecretKeySpec(material, ALGORITHM))
            return HmacPhoneHasher(mac.doFinal(PURPOSE.toByteArray()))
        }
    }
}

/** Asks notification-service to text a verification code (template `verify_phone`, the code only). */
interface PhoneCodeNotifier {
    fun sendCode(
        userId: UUID,
        number: String,
        code: String,
    )
}
