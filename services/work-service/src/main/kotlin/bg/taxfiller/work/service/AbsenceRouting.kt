package bg.taxfiller.work.service

import bg.taxfiller.records.AbsenceProjection
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordKind
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.util.UUID

/**
 * Sends a record the system is about to make for a member who is away today to their cover (AF05; the rule is
 * libs/records' `AbsenceCover`). Only the system's own creates ask it: what a person assigns stays as made, and
 * records assigned before the absence do not move.
 */
class AbsenceRouting(
    private val absences: AbsenceProjection,
    private val json: ObjectMapper,
    private val clock: Clock,
) {
    /**
     * The server-set fields that put [data] (a new record of [kind]) on the cover: the assignee, and `coveredFor` the
     * member who is away. Null when it stays as it is. A job's reviewer never becomes its preparer this way.
     */
    fun toCover(
        kind: RecordKind,
        firmId: UUID,
        data: ObjectNode,
    ): ObjectNode? {
        val field = kind.assigneeField ?: return null
        val assignee = uuidIn(data, field)?.toString() ?: return null
        val cover = absences.coverFor(firmId, assignee, uuidIn(data, RecordRules.CLIENT_ID), clock.instant()) ?: return null
        if (cover == data.path(JobKind.REVIEWER_ID).asText("")) return null
        return json.createObjectNode().put(field, cover).put(RecordKind.COVERED_FOR, assignee)
    }
}
