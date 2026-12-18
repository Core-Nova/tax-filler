package bg.taxfiller.compliance.config

import bg.taxfiller.compliance.event.ResealScheduler
import bg.taxfiller.compliance.model.FieldCipher
import bg.taxfiller.compliance.repository.JdbcResealRepository
import bg.taxfiller.compliance.repository.ResealStore
import bg.taxfiller.compliance.service.FirmTransactions
import bg.taxfiller.compliance.service.SealedContentReseal
import bg.taxfiller.security.rotation.KeyRotationJob
import bg.taxfiller.security.rotation.KeyUsageSink
import bg.taxfiller.web.KeyUsageGauges
import com.fasterxml.jackson.databind.ObjectMapper
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.scheduling.annotation.EnableScheduling

/** The field key rotation (P07): the re-seal job over `sealed_content` and the owners' keyed indexes, and its report. */
@Configuration
class KeyRotationConfig {
    @Bean
    fun resealStore(jdbc: JdbcClient): ResealStore = JdbcResealRepository(jdbc)

    @Bean
    fun sealedContentReseal(
        store: ResealStore,
        cipher: FieldCipher,
        transactions: FirmTransactions,
        json: ObjectMapper,
    ): SealedContentReseal = SealedContentReseal(store, cipher, transactions, json)

    @Bean
    fun keyRotationJob(
        reseal: SealedContentReseal,
        cipher: FieldCipher,
        props: ComplianceProperties,
        registry: ObjectProvider<MeterRegistry>,
    ): KeyRotationJob {
        val sink = registry.ifAvailable?.let { KeyUsageGauges(it) } ?: KeyUsageSink { _, _ -> }
        return KeyRotationJob(SERVICE, listOf(reseal), cipher.activeKeyId, props.crypto.resealBatch, sink)
    }

    private companion object {
        const val SERVICE = "compliance-service"
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.compliance.crypto", name = ["reseal-enabled"], havingValue = "true", matchIfMissing = true)
class ResealSchedulingConfig {
    @Bean
    fun resealScheduler(job: KeyRotationJob): ResealScheduler = ResealScheduler(job)
}
