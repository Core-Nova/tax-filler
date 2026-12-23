package bg.taxfiller.billing.config

import bg.taxfiller.billing.client.HmacWebhookSignature
import bg.taxfiller.billing.client.SandboxPages
import bg.taxfiller.billing.client.SandboxPaymentProvider
import bg.taxfiller.billing.event.SandboxNoticeScheduler
import bg.taxfiller.billing.service.PaymentWebhookService
import bg.taxfiller.billing.service.SandboxCheckoutPages
import bg.taxfiller.billing.service.SandboxNoticeDelivery
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import java.time.Clock

/**
 * Wiring of the `sandbox` payment provider (OP14), only with `taxfiller.billing.payments.provider=sandbox` or (V31)
 * `taxfiller.billing.plans.payment-provider=sandbox`: the provider, which signs its own notices with the webhook secret
 * (so it needs one), their delivery to the webhook and, in development, its checkout page.
 */
@Configuration
@ConditionalOnExpression(SandboxConfig.SANDBOX_IN_USE)
class SandboxConfig {
    @Bean
    fun sandboxPaymentProvider(
        props: BillingProperties,
        json: ObjectMapper,
        clock: Clock,
    ): SandboxPaymentProvider {
        val payments = props.payments
        require(payments.webhookSecret.isNotBlank()) { "the sandbox payment provider needs taxfiller.billing.payments.webhook-secret" }
        val checkoutPages = payments.sandboxCheckoutUrl.ifBlank { payments.fakeCheckoutUrl }
        val pages = SandboxPages(checkoutPages, payments.fakeSetupUrl, payments.sandboxActionUrl)
        return SandboxPaymentProvider(pages, HmacWebhookSignature(payments.webhookSecret), json, clock)
    }

    @Bean
    fun sandboxNoticeDelivery(
        sandbox: SandboxPaymentProvider,
        webhook: PaymentWebhookService,
    ): SandboxNoticeDelivery = SandboxNoticeDelivery(sandbox, webhook)

    /** The sandbox's own checkout page (development only, `taxfiller.billing.payments.sandbox-pages=true`). */
    @Bean
    @ConditionalOnProperty(prefix = "taxfiller.billing.payments", name = ["sandbox-pages"], havingValue = "true")
    fun sandboxCheckoutPages(
        sandbox: SandboxPaymentProvider,
        delivery: SandboxNoticeDelivery,
    ): SandboxCheckoutPages = SandboxCheckoutPages(sandbox, delivery)

    companion object {
        /** The sandbox is wired when firm payments or plan payments (V31) use it. */
        const val SANDBOX_IN_USE =
            "'\${taxfiller.billing.payments.provider:fake}' == '${SandboxPaymentProvider.NAME}' or " +
                "'\${taxfiller.billing.plans.payment-provider:}' == '${SandboxPaymentProvider.NAME}'"
    }
}

/** The sandbox's notices posted on a timer; off with `taxfiller.billing.payments.sandbox-auto-deliver=false` (tests). */
@Configuration
@EnableScheduling
@ConditionalOnExpression(SandboxConfig.SANDBOX_IN_USE)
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
