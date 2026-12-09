package bg.taxfiller.conversation.client

import bg.taxfiller.conversation.model.Caller
import bg.taxfiller.conversation.model.ReadableRecord
import bg.taxfiller.conversation.model.RecordOwnerUnavailableException
import bg.taxfiller.conversation.model.RecordReads
import bg.taxfiller.conversation.model.RecordReference
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpHeaders
import org.springframework.web.client.HttpClientErrorException
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.util.UUID

/**
 * [RecordReads] over the owning service's own read route (`GET <records>/{id}`), with the caller's token forwarded, so
 * the owner decides with its own rules (404 for another firm or a restricted client). [records] maps a reference kind
 * (`work:job`) to the URL of its records (`http://work-service:8092/v1/jobs`); a kind not listed is not readable. The
 * record's client group is its envelope's `data.clientId` (a client group is its own). 401, 403 and 404 mean not
 * readable; any other failure is 503 `record_owner_unavailable`. Nothing of the record but that id is kept.
 */
class HttpRecordReads(
    private val records: Map<String, String>,
) : RecordReads {
    private val http = RestClient.create()

    override fun readable(
        caller: Caller,
        ref: RecordReference,
        bearerToken: String?,
    ): ReadableRecord? {
        val base = records[ref.kind] ?: return null
        val body =
            try {
                http
                    .get()
                    .uri("${base.trimEnd('/')}/{id}", ref.id)
                    .headers { headers -> bearerToken?.let { headers.set(HttpHeaders.AUTHORIZATION, "Bearer $it") } }
                    .retrieve()
                    .body(JsonNode::class.java)
            } catch (e: HttpClientErrorException) {
                if (e.statusCode.value() in REFUSED) return null
                throw RecordOwnerUnavailableException()
            } catch (_: RestClientException) {
                throw RecordOwnerUnavailableException()
            }
        return ReadableRecord(clientOf(ref, body))
    }

    private fun clientOf(
        ref: RecordReference,
        body: JsonNode?,
    ): UUID? {
        if (ref.type == CLIENT) return ref.id
        val text =
            body
                ?.path("data")
                ?.path("clientId")
                ?.asText("")
                .orEmpty()
        return runCatching { UUID.fromString(text) }.getOrNull()
    }

    companion object {
        private val REFUSED = setOf(401, 403, 404)
        private const val CLIENT = "client"

        /** `work:job=http://...,practice:client=http://...` (config) as kind → URL; malformed entries are left out. */
        fun parse(entries: List<String>): Map<String, String> =
            entries
                .map { it.trim() }
                .filter { it.contains('=') }
                .associate { it.substringBefore('=').trim() to it.substringAfter('=').trim() }
                .filter { (kind, url) -> kind.isNotEmpty() && url.startsWith("http") }
    }
}
