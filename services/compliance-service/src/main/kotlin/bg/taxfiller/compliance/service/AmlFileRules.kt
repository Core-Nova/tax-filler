package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.event.AmlFileFacts
import bg.taxfiller.compliance.event.ComplianceEventRecorder
import bg.taxfiller.compliance.model.AmlChecks
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.ChecksIncompleteException
import bg.taxfiller.compliance.model.ClientStatuses
import bg.taxfiller.compliance.model.CompliancePermissions
import bg.taxfiller.compliance.model.RecordChange
import bg.taxfiller.compliance.model.RetentionPolicy
import bg.taxfiller.compliance.model.ReviewPolicy
import bg.taxfiller.compliance.model.RiskAnswers
import bg.taxfiller.compliance.model.RiskRatings
import bg.taxfiller.compliance.model.RiskScoring
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.model.TransitionContext
import bg.taxfiller.compliance.model.ValidationFailedException
import bg.taxfiller.compliance.repository.RecordReader
import bg.taxfiller.messaging.ComplianceEvents
import bg.taxfiller.records.DuplicateRecordException
import bg.taxfiller.records.Transition
import bg.taxfiller.security.authz.Permission
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ArrayNode
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** What the AML file rules work with: the files, the client check (and its guard), the scoring, the seal's index and events. */
data class AmlFileParts(
    val reader: RecordReader,
    val clients: ClientReferences,
    val scoring: RiskScoring,
    val rounds: AmlRounds,
    val evidence: EvidenceReleases,
) {
    val sealed: SealedFields get() = rounds.sealed
    val events: ComplianceEventRecorder get() = evidence.events
}

/**
 * AML files: a new file names a client group the caller may write AML for (the decision function decides it; a hidden
 * one is 400 `not_found`), and a group has at most one open file (409 `duplicate`). The preparer is who made or last
 * submitted it. Every change derives the rating and its reasons from the answers, keeps the `partner` check exactly
 * while the rating is high, and indexes the owners' names and identifiers for `q`. Submitting needs every check and a
 * rating (422 `checks_incomplete`); approving sets the reviewer and the review dates (`[verify]` intervals) and, for a
 * high rating, asks the decision function for `aml.approve` and ticks the `partner` check; a rejection needs a
 * comment; a re-review keeps the round before it ([AmlRounds]) and starts the checks again. A move rates the file again
 * from its answers, so a rating stored under an earlier rule never decides who approves. A file under a hold is not
 * deleted, not even a draft. A file for a client who is already former gets `keepUntil` on create, and one rejected while
 * no relationship exists gets it from the rejection date `[verify]`. Evidence taken off a draft is released
 * ([EvidenceReleases]). Events: `aml.submitted` (and `aml.high_risk`), `aml.approved`, and
 * `aml.clearance_ended` when a file is rejected (V47): practice-service then starts no new work for the group.
 */
class AmlFileRules(
    private val parts: AmlFileParts,
    private val policy: ReviewPolicy,
    private val retention: RetentionPolicy,
    private val clock: Clock,
    private val json: ObjectMapper,
) : RecordRules {
    override val type = AmlFileKind.type

    override fun prepare(draft: Draft): ObjectNode {
        val data = draft.data.deepCopy()
        val before = draft.before
        if (before == null) {
            prepareNew(draft, data)
        } else {
            before.clientId?.let { data.put(AmlFileKind.CLIENT_ID, it.toString()) }
        }
        derive(data)
        return data
    }

    private fun prepareNew(
        draft: Draft,
        data: ObjectNode,
    ) {
        val clientId = uuidIn(data, AmlFileKind.CLIENT_ID) ?: throw ValidationFailedException(AmlFileKind.CLIENT_ID, "required")
        parts.clients.requireClient(draft.caller, clientId, CompliancePermissions.AML_WRITE)
        val open = parts.reader.ofClient(AmlFileKind.table, draft.caller.firmId, clientId, AmlFileKind.OPEN)
        if (open.isNotEmpty()) throw DuplicateRecordException()
        listOf(
            AmlFileKind.APPROVED_BY,
            AmlFileKind.LAST_REVIEW,
            AmlFileKind.NEXT_REVIEW,
            AmlFileKind.KEEP_UNTIL,
            AmlFileKind.RETENTION,
            AmlFileKind.HOLD,
        ).forEach { data.remove(it) }
        keepUntilOfFormerClient(draft.caller.firmId, clientId)?.let { data.put(AmlFileKind.KEEP_UNTIL, it.toString()) }
        data.put(AmlFileKind.PREPARED_BY, draft.caller.sub)
        data.set<JsonNode>(AmlFileKind.CHECKS, freshChecks())
        data.set<JsonNode>(AmlFileKind.OWNERS, json.createArrayNode())
        data.set<JsonNode>(AmlFileKind.DOCUMENTS, json.createArrayNode())
    }

    /**
     * A client who is already former, or a prospect closed as lost (the status event came first): the same `keepUntil` the event would have set, from
     * the moment the client became former, so the retention sweep deletes this file too.
     */
    private fun keepUntilOfFormerClient(
        firmId: UUID,
        clientId: UUID,
    ): LocalDate? =
        parts.clients
            .statusOf(firmId, clientId)
            ?.takeIf { it.status == ClientStatuses.FORMER || it.status == ClientStatuses.LOST }
            ?.let { retention.keepUntil(it.since, ZONE) }

    /** Rating and reasons from the answers, the `partner` check while high, and the owners' search index. */
    private fun derive(data: ObjectNode) {
        rate(data, data)
        val index =
            data
                .path(AmlFileKind.OWNERS)
                .flatMap { owner -> listOf(owner.path(NAME), owner.path(IDENTIFIER)) }
                .filter { it.isTextual && it.asText().isNotBlank() }
                .map { parts.sealed.textIndex(it.asText()) }
                .distinct()
        if (index.isEmpty()) data.remove(AmlFileKind.OWNER_INDEX) else data.set<JsonNode>(AmlFileKind.OWNER_INDEX, json.valueToTree(index))
    }

    /** Sets the rating, its reasons and the `partner` check of [data] from the answers in [opened]. */
    private fun rate(
        data: ObjectNode,
        opened: ObjectNode,
    ) {
        val answers = opened.get(AmlFileKind.ANSWERS)?.takeIf { it.isObject }
        if (answers == null) {
            data.remove(listOf(AmlFileKind.RATING, AmlFileKind.RATING_REASONS))
        } else {
            val result = parts.scoring.rate(json.treeToValue(answers, RiskAnswers::class.java))
            data.put(AmlFileKind.RATING, result.rating)
            data.set<JsonNode>(AmlFileKind.RATING_REASONS, json.valueToTree(result.reasons))
        }
        syncPartner(data)
    }

    /** The `partner` check is on the list exactly while the rating is high (kept as it was when it stays). */
    private fun syncPartner(data: ObjectNode) {
        val checks = (data.get(AmlFileKind.CHECKS) as? ArrayNode) ?: freshChecks()
        val withoutPartner = checks.filterNot { it.path(KEY).asText() == AmlChecks.PARTNER }
        val partner = checks.firstOrNull { it.path(KEY).asText() == AmlChecks.PARTNER } ?: check(AmlChecks.PARTNER)
        val high = data.path(AmlFileKind.RATING).asText() == RiskRatings.HIGH
        data.set<JsonNode>(
            AmlFileKind.CHECKS,
            json.createArrayNode().addAll(if (high) withoutPartner + listOf(partner) else withoutPartner),
        )
    }

    override fun moving(
        context: TransitionContext,
        move: Transition<TransitionContext>,
    ): ObjectNode {
        val data = context.record.data.deepCopy()
        val caller = context.caller
        // the stored rating may come from an earlier release's rule; a closed round keeps the rating it was approved with
        if (move.to != AmlFileKind.REJECTED) rate(data, openedDataOf(context.record))
        when (move.to) {
            AmlFileKind.SUBMITTED -> {
                missingForSubmit(data).takeIf { it.isNotEmpty() }?.let { throw ChecksIncompleteException(it) }
                data.put(AmlFileKind.PREPARED_BY, caller.sub)
                data.put(AmlFileKind.SUBMITTED_AT, clock.instant().toString())
                data.remove(listOf(AmlFileKind.APPROVED_BY, AmlFileKind.APPROVED_AT))
            }
            AmlFileKind.APPROVED -> approving(context, data)
            AmlFileKind.REJECTED -> {
                commentOf(context)
                startRetentionWithoutRelationship(context.record, data)
            }
            AmlFileKind.REREVIEW -> {
                data.set<JsonNode>(AmlFileKind.CHECKS, freshChecks())
                data.remove(listOf(AmlFileKind.APPROVED_BY, AmlFileKind.APPROVED_AT, AmlFileKind.SUBMITTED_AT))
                syncPartner(data)
            }
        }
        return data
    }

    /**
     * A file rejected for a group that is not a client (a prospect, or one practice-service never reported a status of)
     * is kept for the ordinary period from today: no relationship will end later to start it (ЗМИП чл. 67 does not name
     * the start for this case `[verify]`). When the group becomes a client the end date goes ([RetentionService]).
     */
    private fun startRetentionWithoutRelationship(
        record: StoredRecord,
        data: ObjectNode,
    ) {
        val status = parts.clients.statusOf(record.firmId, record.clientId!!)?.status
        if (status != null && status != ClientStatuses.PROSPECT && status != ClientStatuses.LOST) return
        data.putRetention(retention.ended(retentionOf(record), retention.keepUntil(clock.instant(), ZONE)))
    }

    private fun openedDataOf(record: StoredRecord): ObjectNode =
        parts.sealed
            .reveal(AmlFileKind, listOf(record))
            .first()
            .data

    /** The reviewer, the review dates and (high rating) the partner's own decision and the ticked `partner` check. */
    private fun approving(
        context: TransitionContext,
        data: ObjectNode,
    ) {
        val caller = context.caller
        val rating = AmlFileKind.ratingOf(context.record.copy(data = data))
        if (rating == RiskRatings.HIGH) {
            caller.principal?.let {
                parts.clients.guard.require(it, Permission.AML_APPROVE, ClientReferences.resourceOf(AmlFileKind, context.record))
            }
            val checks =
                data.path(AmlFileKind.CHECKS).map {
                    if (it.path(KEY).asText() ==
                        AmlChecks.PARTNER
                    ) {
                        done(AmlChecks.PARTNER, caller.sub)
                    } else {
                        it
                    }
                }
            data.set<JsonNode>(AmlFileKind.CHECKS, json.createArrayNode().addAll(checks))
        }
        val today = today()
        data.put(AmlFileKind.APPROVED_BY, caller.sub)
        data.put(AmlFileKind.APPROVED_AT, clock.instant().toString())
        data.put(AmlFileKind.LAST_REVIEW, today.toString())
        data.put(AmlFileKind.NEXT_REVIEW, today.plus(policy.intervalFor(rating)).toString())
    }

    override fun moveNote(context: TransitionContext): String? = if (context.input.containsKey(COMMENT)) commentOf(context) else null

    private fun commentOf(context: TransitionContext): String {
        val comment = (context.input[COMMENT] as? String)?.trim().orEmpty()
        if (comment.isEmpty()) throw ValidationFailedException("input.$COMMENT", "required")
        if (comment.length > MAX_NOTE) throw ValidationFailedException("input.$COMMENT", "too_long")
        return comment
    }

    override fun saved(change: RecordChange) {
        parts.evidence.afterChange(change)
        val after = change.after ?: return
        val before = change.before
        if (before?.status == after.status) return
        if (before != null && after.status == AmlFileKind.REREVIEW) parts.rounds.close(before, change.caller, after.updatedAt)
        val facts = AmlFileFacts(after.firmId, after.id, after.clientId!!, AmlFileKind.ratingOf(after))
        val actor = change.caller.eventActorId
        when (after.status) {
            AmlFileKind.SUBMITTED -> {
                parts.events.amlFile(ComplianceEvents.AML_SUBMITTED, actor, facts)
                if (facts.rating == RiskRatings.HIGH) parts.events.amlFile(ComplianceEvents.AML_HIGH_RISK, actor, facts)
            }
            AmlFileKind.APPROVED -> parts.events.amlFile(ComplianceEvents.AML_APPROVED, actor, facts)
            // V47: ids only, no rating and no word on why
            AmlFileKind.REJECTED -> parts.events.amlFile(ComplianceEvents.AML_CLEARANCE_ENDED, actor, facts.copy(rating = null))
        }
    }

    override fun deleteBlocker(record: StoredRecord): String? =
        when {
            record.status != AmlFileKind.DRAFT -> NOT_DRAFT
            record.data.hasNonNull(AmlFileKind.HOLD) -> ON_HOLD
            else -> null
        }

    override fun offers(
        record: StoredRecord,
        key: String,
    ): Boolean = key != SUBMIT || missingForSubmit(record.data).isEmpty()

    override fun clientIdOf(draft: Draft): UUID? = uuidIn(draft.data, AmlFileKind.CLIENT_ID)

    /** The checks not done yet, and `rating` while the file has none. */
    private fun missingForSubmit(data: JsonNode): List<String> {
        val done =
            data
                .path(AmlFileKind.CHECKS)
                .filter { it.path(DONE).asBoolean(false) }
                .map { it.path(KEY).asText() }
                .toSet()
        val missing = AmlChecks.REQUIRED.filterNot { it in done }
        val unrated = !data.path(AmlFileKind.RATING).isTextual && AmlChecks.RATING !in missing
        return if (unrated) missing + AmlChecks.RATING else missing
    }

    private fun freshChecks(): ArrayNode = json.createArrayNode().addAll(AmlChecks.REQUIRED.map { check(it) })

    private fun check(key: String): ObjectNode = json.createObjectNode().put(KEY, key).put(DONE, false)

    private fun done(
        key: String,
        by: String,
    ): ObjectNode = check(key).put(DONE, true).put(DONE_AT, clock.instant().toString()).put(DONE_BY, by)

    private fun today(): LocalDate = LocalDate.ofInstant(clock.instant(), ZONE)

    companion object {
        const val SUBMIT = "submit"
        const val NOT_DRAFT = "not_draft"
        const val ON_HOLD = "on_hold"
        const val KEY = "key"
        const val DONE = "done"
        const val DONE_AT = "doneAt"
        const val DONE_BY = "doneBy"
        const val COMMENT = "comment"
        const val NAME = "name"
        const val IDENTIFIER = "identifier"
        const val MAX_NOTE = 500

        /** The firm's dates (review dates, the extract's age) are Bulgarian calendar days. */
        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
