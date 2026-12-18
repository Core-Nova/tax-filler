package bg.taxfiller.audit.mapper

import bg.taxfiller.security.authz.DecisionRecord
import bg.taxfiller.security.authz.DecisionRecords
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Instant
import java.time.format.DateTimeParseException
import java.util.UUID

/** An incoming `audit.decision.v1` payload: the record, or why it cannot be kept (a code, never the payload). */
sealed interface ParsedDecision {
    data class Valid(
        val record: DecisionRecord,
    ) : ParsedDecision

    data class Rejected(
        val reason: String,
    ) : ParsedDecision
}

/**
 * Reads `audit.decision.v1` as a tolerant reader (PV15b): fields it does not know are ignored, and a `schemaVersion`
 * above the one it was built for is read like the known one (a producer one release ahead must not lose access
 * decisions); only the fields it knows are stored and hashed. A missing or non-numeric `schemaVersion`, one below 1, or
 * a missing required field is rejected. The time is normalised to the contract's form (UTC, milliseconds), so the
 * canonical JSON the hash covers is the same on every reading.
 */
class DecisionEventMapper(
    private val json: ObjectMapper,
) {
    fun parse(data: ByteArray): ParsedDecision {
        val node =
            try {
                json.readTree(data)
            } catch (_: java.io.IOException) {
                return ParsedDecision.Rejected("malformed_json")
            }
        if (node == null || !node.isObject) return ParsedDecision.Rejected("malformed_json")
        val version = node.path("schemaVersion")
        if (!version.isInt || version.intValue() < DecisionRecord.SCHEMA_VERSION) {
            return ParsedDecision.Rejected("unsupported_schema_version")
        }
        val missing = REQUIRED.firstOrNull { !node.path(it).isTextual || node.path(it).textValue().isEmpty() }
        if (missing != null) return ParsedDecision.Rejected("missing_$missing")
        val result = node.path("result").textValue()
        if (result != DecisionRecord.RESULT_ALLOW && result != DecisionRecord.RESULT_DENY) return ParsedDecision.Rejected("invalid_result")
        val time = instantOf(node.path("time").textValue()) ?: return ParsedDecision.Rejected("invalid_time")
        if (!isUuid(node.path("decisionId").textValue())) return ParsedDecision.Rejected("invalid_decision_id")
        return ParsedDecision.Valid(record(node, time))
    }

    private fun record(
        node: JsonNode,
        time: Instant,
    ): DecisionRecord =
        DecisionRecord(
            schemaVersion = DecisionRecord.SCHEMA_VERSION,
            decisionId = node.path("decisionId").textValue().lowercase(),
            time = DecisionRecords.formatTime(time),
            service = node.path("service").textValue(),
            subject = node.path("subject").textValue(),
            actor = text(node, "actor"),
            relationship = text(node, "relationship"),
            bundle = text(node, "bundle"),
            permission = node.path("permission").textValue(),
            resourceType = node.path("resourceType").textValue(),
            resourceId = text(node, "resourceId")?.takeIf(::isUuid),
            owner = text(node, "owner"),
            firmId = text(node, "firmId")?.takeIf(::isUuid),
            clientId = text(node, "clientId")?.takeIf(::isUuid),
            result = node.path("result").textValue(),
            reason = text(node, "reason"),
            needsSecondApprover = node.path("needsSecondApprover").asBoolean(false),
            requestId = text(node, "requestId"),
            traceId = text(node, "traceId"),
        )

    private fun text(
        node: JsonNode,
        field: String,
    ): String? = node.path(field).takeIf { it.isTextual }?.textValue()

    private fun instantOf(text: String): Instant? =
        try {
            Instant.parse(text)
        } catch (_: DateTimeParseException) {
            null
        }

    private fun isUuid(text: String): Boolean =
        try {
            UUID.fromString(text).toString() == text.lowercase()
        } catch (_: IllegalArgumentException) {
            false
        }

    private companion object {
        val REQUIRED = listOf("decisionId", "time", "service", "subject", "permission", "resourceType", "result")
    }
}
