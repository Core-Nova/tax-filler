package bg.taxfiller.accounting.config

import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter
import org.springframework.web.client.RestClient
import java.time.Duration

/**
 * The [RestClient] of a service-to-service hop (F02: wrapped by the generated client): [baseUrl] and a connect and read
 * timeout of [timeout]. [json] is the application's own mapper, so that a day travels as the contract has it (`2026-06-01`).
 */
fun timedRestClient(
    baseUrl: String,
    timeout: Duration,
    json: ObjectMapper,
): RestClient =
    RestClient
        .builder()
        .baseUrl(baseUrl.trimEnd('/'))
        .messageConverters { all ->
            all.replaceAll { if (it is MappingJackson2HttpMessageConverter) MappingJackson2HttpMessageConverter(json) else it }
        }.requestFactory(
            SimpleClientHttpRequestFactory().apply {
                setConnectTimeout(timeout.toMillis().toInt())
                setReadTimeout(timeout.toMillis().toInt())
            },
        ).build()
