// GENERATED from contracts/openapi/work.yaml and contracts/service-calls.yaml by scripts/contract-clients.mjs.
// Do not edit: change the contract or the call map and run `pnpm contracts:clients`.
package bg.taxfiller.contracts.work

import org.springframework.http.HttpHeaders
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.time.LocalDate
import java.util.Optional
import java.util.UUID

/**
 * `GET /v1/jobs/{id}` of work-service (`getJob`).
 * Call map: conversation-record-reads.
 */
interface GetJobApi {
    fun getJob(
        id: UUID,
        bearer: String,
    ): Job
}

/**
 * `GET /v1/tasks/{id}` of work-service (`getTask`).
 * Call map: conversation-record-reads.
 */
interface GetTaskApi {
    fun getTask(
        id: UUID,
        bearer: String,
    ): Task
}

/**
 * `GET /v1/time-values` of work-service (`getTimeValues`).
 * Call map: insights-time-values.
 */
interface GetTimeValuesApi {
    fun getTimeValues(
        query: GetTimeValuesQuery,
        bearer: String,
    ): TimeValues
}

/** The query parameters of `getTimeValues`. */
data class GetTimeValuesQuery(
    val from: LocalDate,
    val to: LocalDate,
)

/**
 * work-service's operations that other services call (contracts/service-calls.yaml), over [http] (the
 * RestClient with work-service's base URL). Errors are Spring's RestClientException, as from any RestClient call.
 */
class WorkRestClient(
    private val http: RestClient,
) : GetJobApi,
    GetTaskApi,
    GetTimeValuesApi {
    override fun getJob(
        id: UUID,
        bearer: String,
    ): Job =
        http
            .get()
            .uri("/v1/jobs/{id}", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(Job::class.java)
            ?: throw RestClientException("work-service getJob: empty answer")

    override fun getTask(
        id: UUID,
        bearer: String,
    ): Task =
        http
            .get()
            .uri("/v1/tasks/{id}", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(Task::class.java)
            ?: throw RestClientException("work-service getTask: empty answer")

    override fun getTimeValues(
        query: GetTimeValuesQuery,
        bearer: String,
    ): TimeValues =
        http
            .get()
            .uri { builder ->
                builder
                    .path("/v1/time-values")
                    .queryParamIfPresent("from", Optional.ofNullable(query.from))
                    .queryParamIfPresent("to", Optional.ofNullable(query.to))
                    .build()
            }.header(HttpHeaders.AUTHORIZATION, "Bearer $bearer")
            .retrieve()
            .body(TimeValues::class.java)
            ?: throw RestClientException("work-service getTimeValues: empty answer")
}
