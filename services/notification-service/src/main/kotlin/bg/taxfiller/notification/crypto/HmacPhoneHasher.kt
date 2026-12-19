package bg.taxfiller.notification.crypto

import bg.taxfiller.notification.model.PhoneHasher
import java.util.HexFormat
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * HMAC-SHA256 of an E.164 number under [key] (`NOTIFICATION_ADDRESS_HASH_KEY`, the key of the e-mail suppression list),
 * with its own domain so a number and an address never give the same hash. The number is never stored.
 */
class HmacPhoneHasher(
    private val key: String,
) : PhoneHasher {
    override val available: Boolean = key.isNotBlank()

    override fun hash(phone: String): String {
        check(available) { "no address hash key is configured" }
        val mac = Mac.getInstance(ALGORITHM)
        mac.init(SecretKeySpec(key.toByteArray(Charsets.UTF_8), ALGORITHM))
        mac.update(DOMAIN)
        return HexFormat.of().formatHex(mac.doFinal(phone.trim().toByteArray(Charsets.UTF_8)))
    }

    private companion object {
        const val ALGORITHM = "HmacSHA256"
        val DOMAIN = "phone-number:".toByteArray(Charsets.UTF_8)
    }
}
