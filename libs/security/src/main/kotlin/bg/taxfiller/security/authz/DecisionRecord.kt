package bg.taxfiller.security.authz

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * One access decision as the audit trail keeps it: event `audit.decision.v1` (contracts/asyncapi/events.yaml). Ids and
 * codes only, never a name, an identifier or an amount. [relationship] and [bundle] are null on a deny, [reason] on an
 * allow; [resourceId] is null unless it is a UUID (a path value that is not one could be anything a caller typed).
 * [owner] is the resource's owner (`Resource.owner`: whose data it is), null for platform records and records not
 * found; added to schemaVersion 1 as a minor, additive change, so audit-service can show staff and service access to
 * the person whose data it was. [firmId] is the firm the decided resource belongs to (`Resource.firm`), null for
 * records outside a firm; added the same way (AX11), so audit-service can show a firm's partner who reached the
 * firm's records. [clientId] is the client group the resource belongs to (`Resource.client`, only when it is a UUID),
 * null outside a client; added the same way (AF28), so a firm's access log can say who opened which client.
 */
data class DecisionRecord(
    val schemaVersion: Int = SCHEMA_VERSION,
    val decisionId: String,
    val time: String,
    val service: String,
    val subject: String,
    val actor: String?,
    val relationship: String?,
    val bundle: String?,
    val permission: String,
    val resourceType: String,
    val resourceId: String?,
    val owner: String? = null,
    val firmId: String? = null,
    val clientId: String? = null,
    val result: String,
    val reason: String?,
    val needsSecondApprover: Boolean,
    val requestId: String?,
    val traceId: String?,
) {
    val allowed: Boolean get() = result == RESULT_ALLOW

    companion object {
        /** Version of the payload shape; additive changes keep it, a breaking one moves to `audit.decision.v2`. */
        const val SCHEMA_VERSION = 1
        const val RESULT_ALLOW = "allow"
        const val RESULT_DENY = "deny"
    }
}

/** What was decided: the inputs of the decision function and its answer. */
data class DecisionInput(
    val subject: Subject,
    val permission: Permission,
    val resource: Resource,
    val decision: Decision,
)

/** Where and when it was decided: the record id, the time, the deciding service and the request it belongs to. */
data class DecisionMeta(
    val decisionId: UUID,
    val time: Instant,
    val service: String,
    val requestId: String? = null,
    val traceId: String? = null,
)

/**
 * Builds [DecisionRecord]s and their JSON, the same shape as `toDecisionRecord` in packages/authz and docscan.authz
 * (checked by all three against contracts/permissions/decision-records.yaml).
 */
object DecisionRecords {
    private val UUID_PATTERN = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
    private val OPTIONAL_KEYS = setOf("owner", "firmId", "clientId")
    private val TIME_FORMAT = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC)

    fun of(
        input: DecisionInput,
        meta: DecisionMeta,
    ): DecisionRecord {
        val allow = input.decision as? Decision.Allow
        return DecisionRecord(
            decisionId = meta.decisionId.toString(),
            time = formatTime(meta.time),
            service = meta.service,
            subject = subjectId(input.subject),
            actor = (input.subject as? Subject.Person)?.actor,
            relationship = allow?.relationship?.key,
            bundle = allow?.bundle,
            permission = input.permission.key,
            resourceType = input.resource.type,
            resourceId = input.resource.id.takeIf { UUID_PATTERN.matches(it) },
            owner = input.resource.owner,
            firmId = input.resource.firm,
            clientId = input.resource.client?.takeIf { UUID_PATTERN.matches(it) },
            result = if (allow != null) DecisionRecord.RESULT_ALLOW else DecisionRecord.RESULT_DENY,
            reason = (input.decision as? Decision.Deny)?.reason?.code,
            needsSecondApprover = allow?.needsSecondApprover ?: false,
            requestId = meta.requestId,
            traceId = meta.traceId,
        )
    }

    /** Milliseconds, UTC, always with the fraction: `2026-11-29T10:15:30.123Z`. */
    fun formatTime(time: Instant): String = TIME_FORMAT.format(time.truncatedTo(ChronoUnit.MILLIS))

    /** The token `sub`; a service is named by its client id (what its token's `sub` is). */
    fun subjectId(subject: Subject): String =
        when (subject) {
            is Subject.Person -> subject.sub
            is Subject.Service -> ServiceSets.ALL.firstOrNull { it.service == subject.name }?.clientId ?: subject.name
        }

    /** The event payload: a flat JSON object in a fixed key order, every key present. */
    fun toJson(record: DecisionRecord): String = render(fields(record))

    /**
     * The form audit-service hashes: [toJson] without `owner`, `firmId` and `clientId` when they are null, so a record
     * stored before those fields existed hashes the same as before.
     */
    fun canonicalJson(record: DecisionRecord): String =
        render(
            fields(record).filterNot { (key, value) ->
                key in OPTIONAL_KEYS &&
                    value == null
            },
        )

    private fun render(fields: List<Pair<String, Any?>>): String =
        fields.joinToString(",", "{", "}") { (key, value) -> "${quote(key)}:${jsonValue(value)}" }

    private fun fields(record: DecisionRecord): List<Pair<String, Any?>> =
        listOf(
            "schemaVersion" to record.schemaVersion,
            "decisionId" to record.decisionId,
            "time" to record.time,
            "service" to record.service,
            "subject" to record.subject,
            "actor" to record.actor,
            "relationship" to record.relationship,
            "bundle" to record.bundle,
            "permission" to record.permission,
            "resourceType" to record.resourceType,
            "resourceId" to record.resourceId,
            "owner" to record.owner,
            "firmId" to record.firmId,
            "clientId" to record.clientId,
            "result" to record.result,
            "reason" to record.reason,
            "needsSecondApprover" to record.needsSecondApprover,
            "requestId" to record.requestId,
            "traceId" to record.traceId,
        )

    private fun jsonValue(value: Any?): String =
        when (value) {
            null -> "null"
            is Boolean, is Int -> value.toString()
            else -> quote(value.toString())
        }

    private fun quote(text: String): String {
        val out = StringBuilder(text.length + 2).append('"')
        text.forEach { out.append(escape(it)) }
        return out.append('"').toString()
    }

    private fun escape(c: Char): String =
        when {
            c == '"' -> "\\\""
            c == '\\' -> "\\\\"
            c < ' ' -> "\\u%04x".format(c.code)
            else -> c.toString()
        }
}
