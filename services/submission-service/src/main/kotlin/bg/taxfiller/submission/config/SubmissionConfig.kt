package bg.taxfiller.submission.config

import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.PolicyDecider
import bg.taxfiller.submission.client.FilingClient
import bg.taxfiller.submission.client.HttpFilingClient
import bg.taxfiller.submission.render.FormPdfRenderer
import bg.taxfiller.submission.render.PdfBoxFormRenderer
import bg.taxfiller.submission.repository.JdbcPreparationRepository
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.io.ClassPathResource
import org.springframework.http.client.JdkClientHttpRequestFactory
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.web.client.RestClient
import java.net.http.HttpClient
import java.time.Clock
import java.time.Duration

@ConfigurationProperties("taxfiller.submission")
data class SubmissionProperties(
    val filingUrl: String,
    val connectTimeoutMs: Long = 2000,
    val readTimeoutMs: Long = 15000,
    /** NATS for the `user.deleted` consumer and the erasure confirmation. */
    val natsUrl: String = "nats://localhost:4222",
    /** Off in tests: they call the listener themselves. */
    val consumerEnabled: Boolean = true,
    /** Prefix of the durable consumer names; tests use their own so they never compete with a running service. */
    val consumerPrefix: String = "submission",
)

/** Wires interfaces to their implementations; services and controllers only know the interfaces. */
@Configuration
@EnableConfigurationProperties(SubmissionProperties::class)
class SubmissionConfig {
    @Bean
    fun clock(): Clock = Clock.systemUTC()

    /** The shared decision function (permission catalogue); libs/web builds the guard and the `@Requires` check on it. */
    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()

    @Bean
    fun preparationRepository(jdbc: JdbcClient): JdbcPreparationRepository = JdbcPreparationRepository(jdbc)

    @Bean
    fun filingClient(props: SubmissionProperties): FilingClient {
        val factory =
            JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofMillis(props.connectTimeoutMs)).build(),
            ).apply { setReadTimeout(Duration.ofMillis(props.readTimeoutMs)) }
        return HttpFilingClient(
            RestClient
                .builder()
                .baseUrl(props.filingUrl)
                .requestFactory(factory)
                .build(),
        )
    }

    @Bean
    fun formPdfRenderer(): FormPdfRenderer =
        PdfBoxFormRenderer(
            regularFont = ClassPathResource("fonts/DejaVuSans.ttf").inputStream.use { it.readAllBytes() },
            boldFont = ClassPathResource("fonts/DejaVuSans-Bold.ttf").inputStream.use { it.readAllBytes() },
        )
}
