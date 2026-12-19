package bg.taxfiller.web.errors

import bg.taxfiller.messaging.DeliveryFailure
import bg.taxfiller.messaging.DeliveryFailureReporter
import bg.taxfiller.messaging.DeliveryFailures
import org.springframework.beans.factory.DisposableBean
import org.springframework.beans.factory.InitializingBean
import org.springframework.boot.autoconfigure.AutoConfiguration
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Conditional

/**
 * OP01c: libs/messaging's [DeliveryFailureReporter] port over this library's [ErrorReporter]. A failed delivery or outbox
 * publish becomes one event of kind `consumer` with exactly four extras: `source`, `name` (the durable consumer),
 * `subject` (the event type) and `attempt`. Nothing of the message (payload, headers, ids) ever reaches the reporter.
 */
class ConsumerErrorReporting(
    private val reporter: ErrorReporter,
) : DeliveryFailureReporter {
    override fun failed(
        error: Throwable,
        failure: DeliveryFailure,
    ) = reporter.report(
        error,
        ErrorContext(
            kind = ErrorKind.CONSUMER,
            extra =
                mapOf(
                    "source" to failure.source,
                    "name" to failure.name,
                    "subject" to failure.subject,
                    "attempt" to failure.attempt,
                ),
        ),
    )
}

/** Puts [ConsumerErrorReporting] into libs/messaging's process-wide hook while the application context lives. */
class DeliveryFailureHook(
    private val adapter: DeliveryFailureReporter,
) : InitializingBean,
    DisposableBean {
    override fun afterPropertiesSet() = DeliveryFailures.install(adapter)

    override fun destroy() = DeliveryFailures.install(null)
}

/**
 * Present only where libs/messaging is on the class path and a DSN is configured ([DsnConfigured], as for the scheduler
 * hook): without a DSN nothing is installed and message handling is unchanged. The flag is asked at every report by the
 * [ErrorReporter] itself.
 */
@AutoConfiguration(after = [ErrorReportingAutoConfiguration::class])
@ConditionalOnClass(name = ["bg.taxfiller.messaging.DeliveryFailures"])
@Conditional(DsnConfigured::class)
class DeliveryFailureAutoConfiguration {
    @Bean
    fun deliveryFailureHook(reporter: ErrorReporter): DeliveryFailureHook = DeliveryFailureHook(ConsumerErrorReporting(reporter))
}
