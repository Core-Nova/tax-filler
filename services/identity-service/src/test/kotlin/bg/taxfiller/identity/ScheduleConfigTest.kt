package bg.taxfiller.identity

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean
import org.springframework.core.io.ClassPathResource
import java.time.Duration

/**
 * The tests turn the schedulers off, so a value @Scheduled cannot read would only fail at start in a real run
 * ("1h" is fine for a Duration property but not for fixedDelayString). Every interval @Scheduled reads must be ISO-8601.
 */
class ScheduleConfigTest {
    private val yaml =
        YamlPropertiesFactoryBean()
            .apply { setResources(ClassPathResource("application.yml")) }
            .getObject()!!

    @Test
    fun `intervals read by @Scheduled are ISO-8601 durations`() {
        Duration.parse(yaml.getProperty("taxfiller.identity.signing.check-interval")) shouldBe Duration.ofMinutes(5)
        Duration.parse(yaml.getProperty("taxfiller.identity.sessions.purge-interval")) shouldBe Duration.ofHours(1)
        Duration.parse(yaml.getProperty("taxfiller.identity.legal-notices.interval")) shouldBe Duration.ofHours(1)
        Duration.parse(yaml.getProperty("taxfiller.identity.unconfirmed-account.interval")) shouldBe Duration.ofHours(6)
        Duration.parse(yaml.getProperty("taxfiller.identity.outbox.notify-cleanup-interval")) shouldBe Duration.ofMinutes(1)
    }
}
