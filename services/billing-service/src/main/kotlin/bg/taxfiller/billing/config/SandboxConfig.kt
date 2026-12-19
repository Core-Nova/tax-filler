package bg.taxfiller.billing.config

import bg.taxfiller.billing.client.HmacWebhookSignature
import bg.taxfiller.billing.client.SandboxPages
import bg.taxfiller.billing.client.SandboxPaymentProvider
import bg.taxfiller.billing.event.SandboxNoticeScheduler
import bg.taxfiller.billing.service.PaymentWebhookService
import bg.taxfiller.billing.service.SandboxNoticeDelivery
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import java.time.Clock

/**
 * Wiring of the `sandbox` payment provider (OP14), only with `taxfiller.billing.payments.provider=sandbox`: the
 * provider, which signs its own notices with the webhook secret (so it needs one), and their delivery to the webhook.
 */
@Configuration
@ConditionalOnProperty(prefix = "taxfiller.billing.payments", name = ["provider"], havingValue = SandboxPaymentProvider.NAME)
class SandboxConfig {
    @Bean
    fun sandboxPaymentProvider(
        props: BillingProperties,
        json: ObjectMapper,
        clock: Clock,
    ): SandboxPaymentProvider {
        val payments = props.payments
        require(payments.webhookSecret.isNotBlank()) { "the sandbox payment provider needs taxfiller.billing.payments.webhook-secret" }
        val pages = SandboxPages(payments.fakeCheckoutUrl, payments.fakeSetupUrl, payments.sandboxActionUrl)
        return SandboxPaymentProvider(pages, HmacWebhookSignature(payments.webhookSecret), json, clock)
    }

    @Bean
    fun sandboxNoticeDelivery(
        sandbox: SandboxPaymentProvider,
        webhook: PaymentWebhookService,
    ): SandboxNoticeDelivery = SandboxNoticeDelivery(sandbox, webhook)
}

/** The sandbox's notices posted on a timer; off with `taxfiller.billing.payments.sandbox-auto-deliver=false` (tests). */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "taxfiller.billing.payments", name = ["provider"], havingValue = SandboxPaymentProvider.NAME)
class SandboxSchedulingConfig {
    @Bean
    @ConditionalOnProperty(
        prefix = "taxfiller.billing.payments",
        name = ["sandbox-auto-deliver"],
        havingValue = "true",
        matchIfMissing = true,
    )
    fun sandboxNoticeScheduler(delivery: SandboxNoticeDelivery): SandboxNoticeScheduler = SandboxNoticeScheduler(delivery)
}
