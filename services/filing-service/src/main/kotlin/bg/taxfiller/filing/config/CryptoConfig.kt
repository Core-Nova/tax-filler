package bg.taxfiller.filing.config

import bg.taxfiller.filing.crypto.AesGcmFieldCipher
import bg.taxfiller.filing.crypto.FieldCipher
import bg.taxfiller.filing.crypto.KeyProvider
import bg.taxfiller.filing.crypto.KeyProviders
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** `taxfiller.filing.crypto`: the field keys (`FILING_FIELD_KEYS`) and the id new values are sealed with. */
@ConfigurationProperties("taxfiller.filing.crypto")
data class FieldCryptoProperties(
    val keys: String = "",
    val activeKey: String = "",
)

/** Wiring for the field encryption of personal data. */
@Configuration
@EnableConfigurationProperties(FieldCryptoProperties::class)
class CryptoConfig {
    /** Refuses the development key behind an https issuer, as identity-service does for its second-factor key. */
    @Bean
    fun fieldKeyProvider(
        props: FieldCryptoProperties,
        @Value("\${taxfiller.security.issuer}") issuer: String,
    ): KeyProvider = KeyProviders.create(props.keys, props.activeKey, issuer)

    @Bean
    fun fieldCipher(keys: KeyProvider): FieldCipher = AesGcmFieldCipher(keys)
}
