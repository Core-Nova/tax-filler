package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.FeatureFlags
import bg.taxfiller.identity.repository.PhoneNumberRepository
import org.springframework.stereotype.Service
import java.util.UUID

/** The number a notice may be texted to (AF21): only a verified one, and none while `identity.phone_number` is off. */
fun interface VerifiedPhones {
    fun of(accountId: UUID): String?
}

/** Opens the sealed verified number of an active account for one answer; never logs it. */
@Service
class VerifiedPhoneLookup(
    private val phones: PhoneNumberRepository,
    private val crypto: PhoneCrypto,
    private val flags: FeatureFlags,
) : VerifiedPhones {
    override fun of(accountId: UUID): String? {
        if (!flags.enabled(FeatureFlags.PHONE_NUMBER)) return null
        return phones.verifiedCipher(accountId)?.let(crypto.cipher::decrypt)
    }
}
