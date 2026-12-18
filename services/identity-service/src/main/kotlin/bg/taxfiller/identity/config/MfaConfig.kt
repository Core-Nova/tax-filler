package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.repository.AuthorizationSessionRepository
import bg.taxfiller.identity.service.KeyedSecretCipher
import bg.taxfiller.identity.service.SecretCipher
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.envelope.KeyRing
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.security.oauth2.server.authorization.JdbcOAuth2AuthorizationService
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock

/** Wiring for the second factor and the session store. */
@Configuration
class MfaConfig {
    /**
     * Refuses the development key outside local http runs: every cluster environment has an https issuer. With
     * `IDENTITY_MFA_KEYS` (P07) new values name their key; the passphrase then only opens older values, and the public
     * development passphrase is not used at all behind https.
     */
    @Bean
    fun secretCipher(props: IdentityProperties): SecretCipher {
        val https = props.issuer.startsWith("https://")
        val mfa = props.mfa
        if (mfa.keys.isBlank()) {
            check(!(https && mfa.encryptionKey == DEV_KEY)) { "IDENTITY_MFA_KEY must be set when the issuer is https" }
            return KeyedSecretCipher(null, mfa.encryptionKey)
        }
        val ring = KeyRing.parse(mfa.keys, mfa.activeKey, "IDENTITY_MFA_KEYS")
        return KeyedSecretCipher(ring, mfa.encryptionKey.takeUnless { https && it == DEV_KEY })
    }

    @Bean
    fun identityTransactions(transactions: PlatformTransactionManager): TransactionRunner =
        SpringTransactionRunner(TransactionTemplate(transactions))

    /**
     * One bean is both the authorization store Spring Authorization Server uses (database, standard JDBC schema, so
     * every replica and every restart sees the same sessions) and the `UserSessions` view the admin API reads.
     */
    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun persistentAuthorizationService(
        jdbc: JdbcTemplate,
        clients: RegisteredClientRepository,
        sessions: AuthorizationSessionRepository,
        identityTransactions: TransactionRunner,
        clock: Clock,
        props: IdentityProperties,
    ): PersistentAuthorizationService =
        PersistentAuthorizationService(
            JdbcOAuth2AuthorizationService(jdbc, clients),
            sessions,
            identityTransactions,
            clock,
            props.refreshReuseGrace,
        )

    companion object {
        const val DEV_KEY = "dev-mfa-encryption-key"
    }
}

/** Deletes expired authorizations and rotated refresh tokens on a timer (tests switch it off). */
class AuthorizationPurgeJob(
    private val sessions: AuthorizationSessionRepository,
    private val clock: Clock,
) {
    @Scheduled(fixedDelayString = "\${taxfiller.identity.sessions.purge-interval:PT1H}", initialDelayString = "PT1M")
    fun purge() {
        sessions.purgeExpired(clock.instant())
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(
    prefix = "taxfiller.identity.sessions",
    name = ["purge-enabled"],
    havingValue = "true",
    matchIfMissing = true,
)
class AuthorizationPurgeConfig {
    @Bean
    fun authorizationPurgeJob(
        sessions: AuthorizationSessionRepository,
        clock: Clock,
    ): AuthorizationPurgeJob = AuthorizationPurgeJob(sessions, clock)
}
