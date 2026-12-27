package bg.taxfiller.accounting.config

import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.web.client.RestClient
import java.time.Duration

/** The [RestClient] of a service-to-service hop (F02: wrapped by the generated client): [baseUrl] and a connect and read timeout of [timeout]. */
fun timedRestClient(
    baseUrl: String,
    timeout: Duration,
): RestClient =
    RestClient
        .builder()
        .baseUrl(baseUrl.trimEnd('/'))
        .requestFactory(
            SimpleClientHttpRequestFactory().apply {
                setConnectTimeout(timeout.toMillis().toInt())
                setReadTimeout(timeout.toMillis().toInt())
            },
        ).build()
