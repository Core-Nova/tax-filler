package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.service.AesGcmSecretCipher
import bg.taxfiller.identity.service.SecretCipher
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/** Wiring for the second factor and the session index. */
@Configuration
class MfaConfig {
    /** Refuses the development key outside local http runs: every cluster environment has an https issuer. */
    @Bean
    fun secretCipher(props: IdentityProperties): SecretCipher {
        check(!(props.issuer.startsWith("https://") && props.mfa.encryptionKey == DEV_KEY)) {
            "IDENTITY_MFA_KEY must be set when the issuer is https"
        }
        return AesGcmSecretCipher(props.mfa.encryptionKey)
    }

    /** One bean is both the authorization store Spring Authorization Server uses and the `UserSessions` view the admin API reads. */
    @Bean
    fun trackingAuthorizationService(
        clock: Clock,
        props: IdentityProperties,
    ): TrackingAuthorizationService = TrackingAuthorizationService(clock, props.refreshReuseGrace)

    companion object {
        const val DEV_KEY = "dev-mfa-encryption-key"
    }
}
