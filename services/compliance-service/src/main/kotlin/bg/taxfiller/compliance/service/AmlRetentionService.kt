package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.RecordView
import bg.taxfiller.compliance.model.RetentionDates
import bg.taxfiller.compliance.model.RetentionPolicy
import bg.taxfiller.compliance.model.RetentionReasons
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.model.ValidationFailedException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.JsonNodeFactory
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.LocalDate

/** The dates behind a file's `keepUntil`; a file no partner changed has the date alone. */
internal fun retentionOf(file: StoredRecord): RetentionDates {
    val kept = file.data.path(AmlFileKind.RETENTION)
    if (!kept.isObject) return RetentionDates(baseUntil = dateOf(file.data, AmlFileKind.KEEP_UNTIL))
    return RetentionDates(dateOf(kept, BASE_UNTIL), dateOf(kept, RetentionPolicy.COUNT_FROM), dateOf(kept, LONGER_UNTIL))
}

/** Writes [dates] into a file's `data`: `keepUntil`, and what it comes from once a partner changed something. */
internal fun ObjectNode.putRetention(dates: RetentionDates): ObjectNode {
    putDate(AmlFileKind.KEEP_UNTIL, dates.keepUntil)
    if (!dates.changedByPartner) {
        remove(AmlFileKind.RETENTION)
        return this
    }
    val kept = JsonNodeFactory.instance.objectNode()
    kept.putDate(BASE_UNTIL, dates.baseUntil)
    kept.putDate(RetentionPolicy.COUNT_FROM, dates.countFrom)
    kept.putDate(LONGER_UNTIL, dates.longerUntil)
    set<JsonNode>(AmlFileKind.RETENTION, kept)
    return this
}

private fun ObjectNode.putDate(
    field: String,
    date: LocalDate?,
) {
    if (date == null) remove(field) else put(field, date.toString())
}

private const val BASE_UNTIL = "baseUntil"
private const val LONGER_UNTIL = "longerUntil"

/** A partner's wish to keep a file longer: a [RetentionReasons] code and the date it needs. */
data class LongerRetention(
    val reason: String,
    val keepUntil: LocalDate?,
    val countFrom: LocalDate?,
)

/**
 * What a partner (`aml.approve`) decides about how long a file is kept: a later end or a later start, never an earlier
 * one ([RetentionPolicy]), and a hold that keeps the retention sweep away until it is lifted. Both work at the version
 * read (`If-Match`) in every status, a locked file too, since they change nothing of the review. The history names the
 * fields only; no event and no notice goes out, and the codes are neutral.
 */
class AmlRetentionService(
    core: RecordCore,
    private val commands: RecordCommandService,
    private val policy: RetentionPolicy,
) {
    private val transactions = core.transactions
    private val views = core.views
    private val clock = core.clock

    fun lengthen(
        target: ChangeTarget,
        wish: LongerRetention,
    ): RecordView =
        change(target) { opened ->
            val dates = retentionOf(opened)
            val later =
                if (wish.reason == RetentionReasons.CALENDAR_YEAR) {
                    policy.countedFrom(dates, required(wish.countFrom, RetentionPolicy.COUNT_FROM), today())
                } else {
                    policy.longer(dates, required(wish.keepUntil, RetentionPolicy.KEEP_UNTIL))
                }
            opened.data.deepCopy().putRetention(later)
        }

    /** Holds the file; holding it again for the same reason changes nothing. */
    fun hold(
        target: ChangeTarget,
        reason: String,
    ): RecordView =
        change(target) { opened ->
            val data = opened.data.deepCopy()
            if (data.path(AmlFileKind.HOLD).path(REASON).asText() == reason) return@change data
            val hold =
                JsonNodeFactory.instance
                    .objectNode()
                    .put(REASON, reason)
                    .put(PLACED_AT, clock.instant().toString())
                    .put(PLACED_BY, target.caller.sub)
            data.set<ObjectNode>(AmlFileKind.HOLD, hold)
        }

    /** Lifts the hold; a file past its `keepUntil` then goes with the next sweep. */
    fun lift(target: ChangeTarget): RecordView = change(target) { opened -> opened.data.deepCopy().apply { remove(AmlFileKind.HOLD) } }

    private fun change(
        target: ChangeTarget,
        update: (StoredRecord) -> ObjectNode,
    ): RecordView =
        transactions.inFirm(target.caller.firmId) {
            val current = commands.atVersion(target)
            views.view(target.kind, target.caller, commands.changeIn(target.kind, target.caller, current, update))
        }

    private fun required(
        date: LocalDate?,
        field: String,
    ): LocalDate = date ?: throw ValidationFailedException(field, "required")

    private fun today(): LocalDate = LocalDate.ofInstant(clock.instant(), AmlFileRules.ZONE)

    private companion object {
        const val REASON = "reason"
        const val PLACED_AT = "placedAt"
        const val PLACED_BY = "placedBy"
    }
}
