package bg.taxfiller.conversation.config

import bg.taxfiller.conversation.event.ResealScheduler
import bg.taxfiller.conversation.model.BodyCipher
import bg.taxfiller.conversation.repository.JdbcResealRepository
import bg.taxfiller.conversation.repository.ResealStore
import bg.taxfiller.conversation.service.FirmTransactions
import bg.taxfiller.conversation.service.SealedContentReseal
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

/** The body key rotation (P07): the re-seal job over `sealed_content` and its keyed indexes, and its report. */
@Configuration
class KeyRotationConfig {
    @Bean
    fun resealStore(jdbc: JdbcClient): ResealStore = JdbcResealRepository(jdbc)

    @Bean
    fun sealedContentReseal(
        store: ResealStore,
        cipher: BodyCipher,
        transactions: FirmTransactions,
        json: ObjectMapper,
    ): SealedContentReseal = SealedContentReseal(store, cipher, transactions, json)

    @Bean
    fun keyRotationJob(
        reseal: SealedContentReseal,
        cipher: BodyCipher,
        props: ConversationProperties,
        registry: ObjectProvider<MeterRegistry>,
    ): KeyRotationJob {
        val sink = registry.ifAvailable?.let { KeyUsageGauges(it) } ?: KeyUsageSink { _, _ -> }
        return KeyRotationJob(SERVICE, listOf(reseal), cipher.activeKeyId, props.crypto.resealBatch, sink)
    }

    private companion object {
        const val SERVICE = "conversation-service"
    }
}

@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.conversation.crypto", name = ["reseal-enabled"], havingValue = "true", matchIfMissing = true)
class ResealSchedulingConfig {
    @Bean
    fun resealScheduler(job: KeyRotationJob): ResealScheduler = ResealScheduler(job)
}
