package bg.taxfiller.conversation.client

import bg.taxfiller.conversation.model.AttachmentFiler
import bg.taxfiller.conversation.model.AttachmentStoreUnavailableException
import bg.taxfiller.conversation.model.AttachmentTarget
import bg.taxfiller.conversation.model.MailAttachment
import bg.taxfiller.security.service.ClientCredentialsTokens
import bg.taxfiller.security.service.ServiceTokenUnavailableException
import com.fasterxml.jackson.databind.JsonNode
import org.slf4j.LoggerFactory
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatusCode
import org.springframework.http.MediaType
import org.springframework.http.client.SimpleClientHttpRequestFactory
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.time.Duration
import java.util.UUID

/**
 * [AttachmentFiler] over document-service's `POST /v1/internal/firm-files` and `/{id}/file` (AF14a) with this service's
 * machine token (scope `files:ingest`, `aud` document-service only, P06). The bytes go in the body, the name in a
 * percent-encoded header (never in a URL or a log). A refusal of the file itself (type, size, content, the module off for
 * the firm) is "not filed"; a refused token, a server error or no answer is an outage (503 `attachments_unavailable`: the
 * mail waits at the relay and the stable key files nothing twice). Names and bytes are never logged.
 */
class HttpAttachmentFiler(
    documentsUrl: String,
    private val tokens: ClientCredentialsTokens,
    timeout: Duration = Duration.ofSeconds(30),
) : AttachmentFiler {
    private val base = documentsUrl.trimEnd('/')
    private val http =
        RestClient
            .builder()
            .requestFactory(
                SimpleClientHttpRequestFactory().apply {
                    setConnectTimeout(Duration.ofSeconds(CONNECT_SECONDS))
                    setReadTimeout(timeout)
                },
            ).build()

    override fun file(
        target: AttachmentTarget,
        attachment: MailAttachment,
    ): UUID? {
        val query =
            buildList {
                add("firmId=${target.firmId}")
                target.clientId?.let { add("clientId=$it") }
                target.entityId?.let { add("entityId=$it") }
            }.joinToString("&")
        val key = UUID.nameUUIDFromBytes(target.idempotencyKey.toByteArray())
        val (status, body) =
            send {
                http
                    .post()
                    .uri("$base/v1/internal/firm-files?$query")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer ${tokens.token()}")
                    .header("Idempotency-Key", key.toString())
                    .header("X-File-Name", encoded(attachment.filename))
                    .contentType(mediaType(attachment.mimeType))
                    .body(attachment.bytes)
            }
        if (status.is2xxSuccessful) return body?.path("fileId")?.asText()?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        if (status.value() in REFUSED) return null
        throw AttachmentStoreUnavailableException()
    }

    override fun place(
        firmId: UUID,
        documentId: UUID,
        clientId: UUID,
        entityId: UUID?,
    ): Boolean =
        try {
            val (status, _) =
                send {
                    http
                        .post()
                        .uri("$base/v1/internal/firm-files/$documentId/file")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer ${tokens.token()}")
                        .contentType(MediaType.APPLICATION_JSON)
                        .body(mapOf("firmId" to firmId, "clientId" to clientId, "entityId" to entityId))
                }
            if (!status.is2xxSuccessful) log.warn("attachment not placed: status {}", status.value())
            status.is2xxSuccessful
        } catch (_: AttachmentStoreUnavailableException) {
            false
        }

    /** One call: the status and the JSON answer; no token or no answer is [AttachmentStoreUnavailableException]. */
    private fun send(request: () -> RestClient.RequestHeadersSpec<*>): Pair<HttpStatusCode, JsonNode?> =
        try {
            request().exchange { _, response ->
                response.statusCode to runCatching { response.bodyTo(JsonNode::class.java) }.getOrNull()
            }!!
        } catch (_: RestClientException) {
            throw AttachmentStoreUnavailableException()
        } catch (_: ServiceTokenUnavailableException) {
            throw AttachmentStoreUnavailableException()
        }

    private fun encoded(name: String): String =
        URLEncoder.encode(name.ifBlank { "attachment" }.take(MAX_NAME), StandardCharsets.UTF_8).replace("+", "%20")

    private fun mediaType(mime: String): MediaType =
        runCatching {
            MediaType.parseMediaType(mime)
        }.getOrDefault(MediaType.APPLICATION_OCTET_STREAM)

    private companion object {
        val log = LoggerFactory.getLogger(HttpAttachmentFiler::class.java)

        /** document-service refused this file, not the call: a type, size, content or name it does not take, or the module is off. */
        val REFUSED = setOf(400, 404, 413, 422)
        const val MAX_NAME = 120
        const val CONNECT_SECONDS = 3L
    }
}
