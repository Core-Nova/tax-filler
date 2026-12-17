package bg.taxfiller.submission.client

import bg.taxfiller.submission.model.ChildrenDeclaration
import bg.taxfiller.submission.model.DeclaredChild
import bg.taxfiller.submission.model.DeclaredDecision
import bg.taxfiller.submission.model.DeclaredHome
import bg.taxfiller.submission.model.DeclaredPerson
import bg.taxfiller.submission.model.DeclaredSpouse
import bg.taxfiller.submission.model.FilingCase
import bg.taxfiller.submission.model.FilingComputation
import bg.taxfiller.submission.model.ReliefParties
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.http.HttpHeaders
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
        val body = get("/v1/cases/{id}", caseId, bearerToken)
        return FilingCase(
            id = UUID.fromString(body.field("id").asText()),
            taxYear = body.field("taxYear").asInt(),
            currency = body.field("currency").asText(),
            status = body.field("status").asText(),
            version = body.field("version").asInt(),
            taxpayerId = body.get("taxpayerId")?.takeIf { it.isTextual }?.let { runCatching { UUID.fromString(it.asText()) }.getOrNull() },
            corrective = body.get("kind")?.asText() == "corrective",
        )
    }

    override fun missingCount(
        caseId: UUID,
        bearerToken: String,
    ): Int = get("/v1/cases/{id}/missing", caseId, bearerToken).field("missing").size()

    override fun computation(
        caseId: UUID,
        bearerToken: String,
    ): FilingComputation {
        val body = get("/v1/cases/{id}/computation", caseId, bearerToken)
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
        val body = get("/v1/cases/{id}/details/children", caseId, bearerToken)
        return ChildrenDeclaration(
            caseVersion = body.field("caseVersion").asInt(),
            whole = body.field("whole").asBoolean(),
            declarant = person(body.field("declarant")),
            taxResidence = body.text("taxResidence"),
            children = body.field("children").map(::child),
        )
    }

    override fun reliefParties(
        caseId: UUID,
        bearerToken: String,
    ): ReliefParties {
        val whole = exchange("/v1/cases/{id}/details?reveal=egn", caseId, bearerToken)
        // only the owner in person may read the whole number; anyone else gets the masked read
        val answer = if (whole.status == STATUS_FORBIDDEN) exchange("/v1/cases/{id}/details", caseId, bearerToken) else whole
        val body = read(answer.status, answer.bytes)
        val stored = body.field("stored")
        return ReliefParties(
            caseVersion = body.field("case").field("version").asInt(),
            spouse = stored["spouse"]?.takeIf { it.isObject }?.let(::spouse),
            home = stored["repairedHome"]?.takeIf { it.isObject }?.let(::home),
        )
    }

    private fun spouse(node: JsonNode): DeclaredSpouse =
        DeclaredSpouse(
            firstName = node.text("firstName"),
            middleName = node.text("middleName"),
            lastName = node.text("lastName"),
            personalId = node.text("personalId"),
            loanSignedBy = node.text("loanSignedBy"),
        )

    private fun home(node: JsonNode): DeclaredHome =
        DeclaredHome(
            region = node.text("region"),
            municipality = node.text("municipality"),
            settlement = node.text("settlement"),
            postcode = node.text("postcode"),
            street = node.text("street"),
        )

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
    ): JsonNode {
        val answer = exchange(uri, caseId, bearerToken)
        return read(answer.status, answer.bytes)
    }

    /** One GET with the caller's token: the status and the body bytes, nothing interpreted. */
    private fun exchange(
        uri: String,
        caseId: UUID,
        bearerToken: String,
    ): Answer =
        try {
            http
                .get()
                .uri(uri, caseId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer $bearerToken")
                .exchange { _, response -> Answer(response.statusCode.value(), response.body.readAllBytes()) }!!
        } catch (e: RestClientException) {
            throw FilingUnavailableException(e)
        } catch (e: IOException) {
            throw FilingUnavailableException(e)
        }

    private class Answer(
        val status: Int,
        val bytes: ByteArray,
    )

    private fun read(
        status: Int,
        bytes: ByteArray,
    ): JsonNode =
        when {
            status == STATUS_NOT_FOUND -> throw FilingCaseNotFoundException()
            status == STATUS_CONFLICT -> throw FilingConflictException(code(bytes))
            status !in HTTP_OK -> throw FilingUnavailableException()
            else -> MAPPER.readTree(bytes) ?: throw FilingUnavailableException()
        }

    /** The stable `code` of a problem body; nothing else of the body is kept. */
    private fun code(bytes: ByteArray): String = runCatching { MAPPER.readTree(bytes)["code"]?.asText() }.getOrNull() ?: "conflict"

    private fun JsonNode.field(name: String): JsonNode = this[name]?.takeIf { !it.isNull } ?: throw FilingUnavailableException()

    private companion object {
        const val STATUS_FORBIDDEN = 403
        const val STATUS_NOT_FOUND = 404
        val HTTP_OK = 200..299
        const val STATUS_CONFLICT = 409
        val MAPPER = ObjectMapper()
    }
}
