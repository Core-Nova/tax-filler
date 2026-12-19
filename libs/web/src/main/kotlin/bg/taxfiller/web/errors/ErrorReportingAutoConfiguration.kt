package bg.taxfiller.web.errors

import bg.taxfiller.web.VersionInfoSource
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.autoconfigure.AutoConfiguration
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.boot.task.ThreadPoolTaskSchedulerCustomizer
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Condition
import org.springframework.context.annotation.ConditionContext
import org.springframework.context.annotation.Conditional
import org.springframework.context.annotation.Configuration
import org.springframework.core.env.Environment
import org.springframework.core.type.AnnotatedTypeMetadata
import org.springframework.util.ErrorHandler
import java.time.Clock
import java.time.Duration

/**
 * OP01c: `taxfiller.error-tracking.*`. The DSN and the environment name also come from the BFF's variables
 * `ERROR_TRACKING_DSN` and `ERROR_TRACKING_ENVIRONMENT` ([ErrorTrackingSettings]).
 */
@ConfigurationProperties("taxfiller.error-tracking")
data class ErrorTrackingProperties(
    /** GlitchTip DSN; empty (the default) means no reporter, no thread, no network call. */
    val dsn: String = "",
    /** The environment's name on the events; empty means `ERROR_TRACKING_ENVIRONMENT`, else `dev`. */
    val environment: String = "",
    val maxPerMinute: Int = 30,
    val timeout: Duration = Duration.ofSeconds(2),
)

/** The effective settings: a property wins, then the BFF's environment variable. */
object ErrorTrackingSettings {
    const val DSN_PROPERTY = "taxfiller.error-tracking.dsn"
    const val DSN_VARIABLE = "ERROR_TRACKING_DSN"
    const val ENVIRONMENT_VARIABLE = "ERROR_TRACKING_ENVIRONMENT"

    fun dsn(environment: Environment): String =
        environment
            .getProperty(DSN_PROPERTY)
            .orEmpty()
            .ifBlank { environment.getProperty(DSN_VARIABLE).orEmpty() }
            .trim()

    fun environmentName(
        props: ErrorTrackingProperties,
        environment: Environment,
    ): String =
        props.environment
            .ifBlank { environment.getProperty(ENVIRONMENT_VARIABLE).orEmpty() }
            .trim()
            .ifBlank { "dev" }
}

/** True when a DSN is configured (it may still be malformed: then [ErrorReportingAutoConfiguration] builds no reporter). */
class DsnConfigured : Condition {
    override fun matches(
        context: ConditionContext,
        metadata: AnnotatedTypeMetadata,
    ): Boolean = ErrorTrackingSettings.dsn(context.environment).isNotEmpty()
}

/**
 * OP01c: error reports to GlitchTip in every service that uses this library, with no code in the service.
 *
 * - No DSN (the default) or a malformed one: the [ErrorReporter] bean is [NoErrorReporter]; nothing else is created.
 * - A DSN: a [ScrubbingErrorReporter] that asks the flag `ops.error_reporting` ([ErrorReportingSwitch], through the
 *   service's flag client: [FlagSwitchAutoConfiguration]) at every report; without a flag client it never sends.
 * - Hooks: the shared problem handler's catch-all 500 (`ProblemHandler`), and, with a DSN, the error handler of the
 *   scheduler that runs `@Scheduled` jobs ([ReportingTaskErrorHandler]).
 */
@AutoConfiguration
@EnableConfigurationProperties(ErrorTrackingProperties::class)
class ErrorReportingAutoConfiguration {
    private val log = LoggerFactory.getLogger(ErrorReportingAutoConfiguration::class.java)

    @Bean
    fun errorReporter(
        props: ErrorTrackingProperties,
        environment: Environment,
        version: ObjectProvider<VersionInfoSource>,
        switch: ObjectProvider<ErrorReportingSwitch>,
    ): ErrorReporter {
        val raw = ErrorTrackingSettings.dsn(environment)
        if (raw.isEmpty()) return NoErrorReporter
        val dsn = Dsn.parse(raw)
        if (dsn == null) {
            // the DSN itself is never logged
            log.warn("error tracking is off: the DSN is malformed")
            return NoErrorReporter
        }
        val info = version.getIfAvailable()?.current()
        val settings =
            ReporterSettings(
                service = info?.service ?: environment.getProperty("spring.application.name", "unknown"),
                environment = ErrorTrackingSettings.environmentName(props, environment),
                release = info?.commit ?: "unknown",
            )
        val parts =
            ReporterParts(
                ErrorEventFactory(settings, Clock.systemUTC()),
                ErrorScrubber(LogPatterns.fromClasspath(), jacksonObjectMapper()),
                HttpStoreSender(dsn, props.timeout),
                LoggingDropListener,
            )
        val gate = switch.getIfUnique { ErrorReportingSwitch.OFF }
        return ScrubbingErrorReporter(parts, gate, ReportRateLimit(props.maxPerMinute), ScrubbingErrorReporter.boundedExecutor())
    }

    /**
     * `@Scheduled` jobs: their failures are logged as before and reported (only where a DSN is set). The thread-pool
     * scheduler only: the virtual-thread one (`spring.threads.virtual.enabled`, used by no service) has no error handler
     * before Spring 6.2.
     */
    @Configuration(proxyBeanMethods = false)
    @Conditional(DsnConfigured::class)
    class SchedulerHook {
        @Bean
        fun reportingTaskErrorHandler(reporter: ErrorReporter): ReportingTaskErrorHandler = ReportingTaskErrorHandler(reporter)

        @Bean
        fun reportingThreadPoolScheduler(handler: ReportingTaskErrorHandler): ThreadPoolTaskSchedulerCustomizer =
            ThreadPoolTaskSchedulerCustomizer { it.setErrorHandler(handler) }
    }
}

/** Logs the reason of a dropped report, never its content. */
object LoggingDropListener : DropListener {
    private val log = LoggerFactory.getLogger(ScrubbingErrorReporter::class.java)

    override fun dropped(reason: String) {
        // an error loop drops many reports for the rate: those only at debug
        if (reason == "rate") log.debug("error report dropped: {}", reason) else log.info("error report dropped: {}", reason)
    }
}

/**
 * The scheduler's error handler with a DSN: logs the failure as Spring's default handler does (and suppresses it, as
 * the default does for repeating jobs), then reports it with kind `job`.
 */
class ReportingTaskErrorHandler(
    private val reporter: ErrorReporter,
) : ErrorHandler {
    private val log = LoggerFactory.getLogger(ReportingTaskErrorHandler::class.java)

    override fun handleError(t: Throwable) {
        log.error("Unexpected error occurred in scheduled task", t)
        runCatching { reporter.report(t, ErrorContext(ErrorKind.JOB)) }
    }
}
