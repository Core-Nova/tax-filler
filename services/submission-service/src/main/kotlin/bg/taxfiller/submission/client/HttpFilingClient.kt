package bg.taxfiller.submission.client

import bg.taxfiller.submission.model.ChildrenDeclaration
import bg.taxfiller.submission.model.DeclaredChild
import bg.taxfiller.submission.model.DeclaredDecision
import bg.taxfiller.submission.model.DeclaredPerson
import bg.taxfiller.submission.model.FilingCase
import bg.taxfiller.submission.model.FilingComputation
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatusCode
import org.springframework.web.client.RestClient
import org.springframework.web.client.RestClientException
import java.io.IOException
import java.util.UUID

class HttpFilingClient(
    private val http: RestClient,
) : FilingClient {
    override fun case(
        caseId: UUID,
        bearerToken: String,
    ): FilingCase {
        val body = get("/cases/{id}", caseId, bearerToken)
        return FilingCase(
            id = UUID.fromString(body.field("id").asText()),
            taxYear = body.field("taxYear").asInt(),
            currency = body.field("currency").asText(),
            status = body.field("status").asText(),
            version = body.field("version").asInt(),
        )
    }

    override fun missingCount(
        caseId: UUID,
        bearerToken: String,
    ): Int = get("/cases/{id}/missing", caseId, bearerToken).field("missing").size()

    override fun computation(
        caseId: UUID,
        bearerToken: String,
    ): FilingComputation {
        val body = get("/cases/{id}/computation", caseId, bearerToken)
        return FilingComputation(
            caseVersion = body.field("caseVersion").asInt(),
            rulePackVersion = body.field("rulePackVersion").asText(),
            computedAt = body.field("computedAt").asText(),
            computation = body.field("computation"),
        )
    }

    override fun childrenDeclaration(
        caseId: UUID,
        bearerToken: String,
    ): ChildrenDeclaration {
        val body = get("/cases/{id}/details/children", caseId, bearerToken)
        return ChildrenDeclaration(
            caseVersion = body.field("caseVersion").asInt(),
            whole = body.field("whole").asBoolean(),
            declarant = person(body.field("declarant")),
            taxResidence = body.text("taxResidence"),
            children = body.field("children").map(::child),
        )
    }

    private fun child(node: JsonNode): DeclaredChild =
        DeclaredChild(
            person = person(node.field("person")),
            birthDate = node.text("birthDate"),
            residence = node.text("residence"),
            role = node.text("role"),
            notInStateCare = node["notInStateCare"]?.takeIf { it.isBoolean }?.asBoolean(),
            disabled = node["disabled"]?.asBoolean() ?: false,
            decision =
                node["disabilityDecision"]?.takeIf { it.isObject }?.let {
                    DeclaredDecision(it.text("number"), it.text("date"), it.text("validUntil"))
                },
            otherParent = node["otherParent"]?.takeIf { it.isObject }?.let(::person),
        )

    private fun person(node: JsonNode): DeclaredPerson =
        DeclaredPerson(
            firstName = node.text("firstName"),
            middleName = node.text("middleName"),
            lastName = node.text("lastName"),
            personalId = node.text("personalId"),
            personalIdKind = node.text("personalIdKind"),
        )

    private fun JsonNode.text(name: String): String? = this[name]?.takeIf { it.isTextual }?.asText()

    private fun get(
        uri: String,
        caseId: UUID,
        bearerToken: String,
    ): JsonNode =
        try {
            http
                .get()
                .uri(uri, caseId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                .exchange { _, response -> read(response.statusCode, response.body.readAllBytes()) }
        } catch (e: RestClientException) {
            throw FilingUnavailableException(e)
        } catch (e: IOException) {
            throw FilingUnavailableException(e)
        }

    private fun read(
        status: HttpStatusCode,
        bytes: ByteArray,
    ): JsonNode =
        when {
            status.value() == STATUS_NOT_FOUND -> throw FilingCaseNotFoundException()
            status.value() == STATUS_CONFLICT -> throw FilingConflictException(code(bytes))
            !status.is2xxSuccessful -> throw FilingUnavailableException()
            else -> MAPPER.readTree(bytes) ?: throw FilingUnavailableException()
        }

    /** The stable `code` of a problem body; nothing else of the body is kept. */
    private fun code(bytes: ByteArray): String = runCatching { MAPPER.readTree(bytes)["code"]?.asText() }.getOrNull() ?: "conflict"

    private fun JsonNode.field(name: String): JsonNode = this[name]?.takeIf { !it.isNull } ?: throw FilingUnavailableException()

    private companion object {
        const val STATUS_NOT_FOUND = 404
        const val STATUS_CONFLICT = 409
        val MAPPER = ObjectMapper()
    }
}
