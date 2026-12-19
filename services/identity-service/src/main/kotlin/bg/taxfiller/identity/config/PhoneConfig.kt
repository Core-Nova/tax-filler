package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.NotifyPhoneCodeNotifier
import bg.taxfiller.identity.service.HmacPhoneHasher
import bg.taxfiller.identity.service.PhoneCodeNotifier
import bg.taxfiller.identity.service.PhoneCrypto
import bg.taxfiller.identity.service.PhoneHasher
import bg.taxfiller.identity.service.SecretCipher
import bg.taxfiller.messaging.JetStreamCommandPublisher
import bg.taxfiller.security.envelope.KeyRing
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * Wiring of the phone number (AF21): the number sealed with the MFA [SecretCipher], keyed hashes under a key derived from
 * the same key material (no new secret), and the code texted through notification-service's `notify.sms.requested`.
 */
@Configuration
class PhoneConfig {
    @Bean
    fun phoneHasher(props: IdentityProperties): PhoneHasher {
        val mfa = props.mfa
        val material =
            if (mfa.keys.isBlank()) {
                mfa.encryptionKey.toByteArray()
            } else {
                KeyRing.parse(mfa.keys, mfa.activeKey, "IDENTITY_MFA_KEYS").activeKey().encoded
            }
        return HmacPhoneHasher.derivedFrom(material)
    }

    @Bean
    fun phoneCrypto(
        cipher: SecretCipher,
        hasher: PhoneHasher,
    ): PhoneCrypto = PhoneCrypto(cipher, hasher)

    @Bean
    fun phoneCodeNotifier(
        @Qualifier("notifyPublisher") publisher: JetStreamCommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): PhoneCodeNotifier = NotifyPhoneCodeNotifier(publisher, json, props)
}
