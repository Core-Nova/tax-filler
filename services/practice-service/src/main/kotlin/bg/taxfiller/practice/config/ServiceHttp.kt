package bg.taxfiller.practice.config

import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.web.client.RestClient
import java.time.Duration

/** The [RestClient] of a service-to-service hop (F02a: wrapped by the generated client): [baseUrl] and a connect and read timeout each. */
fun timedRestClient(
    baseUrl: String,
    connectTimeout: Duration,
    readTimeout: Duration,
): RestClient =
    RestClient
        .builder()
        .baseUrl(baseUrl.trimEnd('/'))
        .requestFactory(
            SimpleClientHttpRequestFactory().apply {
                setConnectTimeout(connectTimeout.toMillis().toInt())
                setReadTimeout(readTimeout.toMillis().toInt())
            },
        ).build()
