package bg.taxfiller.accounting.config

import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter
import org.springframework.web.client.RestClient
import java.time.Duration

/**
 * The [RestClient] of a service-to-service hop (F02: wrapped by the generated client): [baseUrl] and a connect and read
 * timeout of [timeout]. [json] is the application's own mapper, so that a day travels as the contract has it (`2026-06-01`),
 * but a field without a value is left out: the contracts make a field optional, not nullable, and tax-engine refuses a null.
 */
fun timedRestClient(
    baseUrl: String,
    timeout: Duration,
    json: ObjectMapper,
): RestClient {
    val withoutNulls = JsonInclude.Value.construct(JsonInclude.Include.NON_NULL, JsonInclude.Include.NON_NULL)
    val sent = json.copy().setDefaultPropertyInclusion(withoutNulls)
    return RestClient
        .builder()
        .baseUrl(baseUrl.trimEnd('/'))
        .messageConverters { all ->
            all.replaceAll { if (it is MappingJackson2HttpMessageConverter) MappingJackson2HttpMessageConverter(sent) else it }
        }.requestFactory(
            SimpleClientHttpRequestFactory().apply {
                setConnectTimeout(timeout.toMillis().toInt())
                setReadTimeout(timeout.toMillis().toInt())
            },
        ).build()
}
