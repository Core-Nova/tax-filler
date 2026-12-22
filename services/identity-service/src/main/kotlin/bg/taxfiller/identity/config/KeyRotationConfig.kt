package bg.taxfiller.identity.config

import bg.taxfiller.identity.repository.JdbcSealedColumnsRepository
import bg.taxfiller.identity.repository.SealedColumnSpecs
import bg.taxfiller.identity.repository.SealedColumnsRepository
import bg.taxfiller.identity.service.KeyWrapper
import bg.taxfiller.identity.service.RotatingSealer
import bg.taxfiller.identity.service.SealedColumnReseal
import bg.taxfiller.identity.service.SecretCipher
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.rotation.KeyRotationJob
import bg.taxfiller.security.rotation.KeyUsageSink
import bg.taxfiller.web.KeyUsageGauges
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled

/** The identity key rotations (P07): one job for the MFA keys, one for the signing KEKs. */
class KeyRotationJobs(
    val mfa: KeyRotationJob,
    val signing: KeyRotationJob,
) {
    /** One batch of each job, then their reports (log lines and gauges). */
    fun tick() {
        listOf(mfa, signing).forEach {
            it.tick()
            it.report()
        }
    }
}

/**
 * Wiring of the re-seal jobs: TOTP secrets and managed clients' fields move to the active MFA key, the signing keys'
 * private halves to the active KEK. A cipher or wrapper that does not name its keys (a test double) gets no source.
 */
@Configuration
class KeyRotationConfig {
    @Bean
    fun sealedColumnsRepository(jdbc: JdbcClient): SealedColumnsRepository = JdbcSealedColumnsRepository(jdbc)

    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun keyRotationJobs(
        repository: SealedColumnsRepository,
        cipher: SecretCipher,
        wrapper: KeyWrapper,
        identityTransactions: TransactionRunner,
        @Value("\${taxfiller.identity.crypto.reseal-batch:200}") batch: Int,
        registry: ObjectProvider<MeterRegistry>,
    ): KeyRotationJobs {
        val sink = registry.ifAvailable?.let { KeyUsageGauges(it) } ?: KeyUsageSink { _, _ -> }
        val mfaSources =
            listOf(
                SealedColumnSpecs.TOTP,
                SealedColumnSpecs.MANAGED_CLIENT,
                SealedColumnSpecs.ACCOUNT_PHONE,
                SealedColumnSpecs.SIGNUP_ORIGIN,
            ).map { spec ->
                SealedColumnReseal(spec, repository, { _, value -> cipher.encrypt(cipher.decrypt(value)) }, identityTransactions)
            }
        val signingSource =
            SealedColumnReseal(
                SealedColumnSpecs.SIGNING_KEY,
                repository,
                { kid, value -> wrapper.wrap(kid, wrapper.unwrap(kid, value)) },
                identityTransactions,
            )
        return KeyRotationJobs(
            KeyRotationJob(SERVICE, mfaSources.takeIf { cipher is RotatingSealer }.orEmpty(), activeOf(cipher), batch, sink),
            KeyRotationJob(SERVICE, listOfNotNull(signingSource.takeIf { wrapper is RotatingSealer }), activeOf(wrapper), batch, sink),
        )
    }

    private fun activeOf(sealer: Any): String = (sealer as? RotatingSealer)?.activeKeyId ?: RotatingSealer.LEGACY

    private companion object {
        const val SERVICE = "identity-service"
    }
}

/** The key rotation timer. Only exists when `taxfiller.identity.crypto.reseal-enabled` is true (the default). */
class ResealScheduler(
    private val jobs: KeyRotationJobs,
) {
    @Scheduled(
        initialDelayString = "\${taxfiller.identity.crypto.reseal-interval:PT5M}",
        fixedDelayString = "\${taxfiller.identity.crypto.reseal-interval:PT5M}",
    )
    fun tick() {
        jobs.tick()
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.identity.crypto", name = ["reseal-enabled"], havingValue = "true", matchIfMissing = true)
class ResealSchedulingConfig {
    @Bean
    fun resealScheduler(jobs: KeyRotationJobs): ResealScheduler = ResealScheduler(jobs)
}
