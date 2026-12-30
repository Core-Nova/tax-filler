package bg.taxfiller.compliance.service

import bg.taxfiller.compliance.entity.SweptFile
import bg.taxfiller.compliance.event.ComplianceEventRecorder
import bg.taxfiller.compliance.event.NotifyCommand
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.model.FeatureFlags
import bg.taxfiller.compliance.model.StoredRecord
import bg.taxfiller.compliance.repository.IdExpiryStore
import bg.taxfiller.compliance.repository.InactiveMembers
import bg.taxfiller.messaging.RecipientAudience
import com.fasterxml.jackson.databind.JsonNode
import java.time.LocalDate
import java.util.UUID

/** The thresholds of an identity document's expiry alert, sharpest last: 30 days, 7 days, the day itself. */
enum class IdExpiryThreshold(
    val code: String,
    val days: Long,
) {
    DAYS_30("30", 30),
    DAYS_7("7", 7),
    EXPIRED("expired", 0),
    ;

    companion object {
        /** The sharpest threshold reached by [expiresOn] as of [today], or null when it is further than 30 days away. */
        fun reached(
            expiresOn: LocalDate,
            today: LocalDate,
        ): IdExpiryThreshold? = entries.lastOrNull { !expiresOn.isAfter(today.plusDays(it.days)) }
    }
}

/**
 * The daily expiry alerts of identity documents in AML files (AF33, flag `firm.aml_id_expiry`, per firm): an `id_card`
 * reference with `expiresOn` that is not superseded, in a file that is submitted, approved or in re-review warns the file's preparer and
 * reviewer (identity's deactivated members left out) 30 days and 7 days before and on the day or later, once each,
 * through `notify.requested` (keys `compliance.aml.id_expiring_30|_7|_expired`, refs `amlFileId`, `clientId`, members
 * only). A pass that finds a document already past a threshold sends the sharpest one only; `aml_id_alert` makes a repeat
 * pass send nothing. A document with nobody to tell is left unmarked, so it is announced once somebody prepares the file.
 * Days are Europe/Sofia days. Ids only: never a name, a number or a date in the payload.
 */
class IdExpiryService(
    private val core: RecordCore,
    private val alerts: IdExpiryStore,
    private val inactive: InactiveMembers,
    private val events: ComplianceEventRecorder,
    private val flags: FeatureFlags,
) {
    /** One pass over at most [limit] files as of today; returns how many alerts it sent. */
    fun runOnce(limit: Int): Int = runOn(LocalDate.ofInstant(core.clock.instant(), AmlFileRules.ZONE), limit)

    fun runOn(
        today: LocalDate,
        limit: Int,
    ): Int {
        val week = today.plusDays(IdExpiryThreshold.DAYS_7.days)
        val until = today.plusDays(IdExpiryThreshold.DAYS_30.days)
        val due = core.transactions.withoutFirm { alerts.filesDue(today, week, until, limit) }
        return due
            .filter { flags.enabled(FeatureFlags.AML_ID_EXPIRY, it.firmId.toString(), emptySet()) }
            .sumOf { file -> core.transactions.inFirm(file.firmId) { announceFile(file, today) } }
    }

    private fun announceFile(
        file: SweptFile,
        today: LocalDate,
    ): Int {
        val row = core.store.reader.find(AmlFileKind.table, file.firmId, file.id) ?: return 0
        val current = core.store.rows.toModel(row)
        val recipients = recipients(current)
        if (recipients.isEmpty()) return 0
        return current.data
            .path(AmlFileKind.DOCUMENTS)
            .filter { it.path(KIND).asText() == ID_CARD && AmlPartsService.isCurrent(it) }
            .count { announce(current, it, recipients, today) }
    }

    private fun announce(
        file: StoredRecord,
        document: JsonNode,
        recipients: List<String>,
        today: LocalDate,
    ): Boolean {
        val expiresOn = runCatching { LocalDate.parse(document.path(EXPIRES_ON).asText()) }.getOrNull() ?: return false
        val documentId = runCatching { UUID.fromString(document.path(DOCUMENT_ID).asText()) }.getOrNull() ?: return false
        val threshold = IdExpiryThreshold.reached(expiresOn, today) ?: return false
        if (!alerts.markSent(file.firmId, file.id, documentId, threshold.code, core.clock.instant())) return false
        val refs = mapOf(AML_FILE_ID to file.id.toString(), CLIENT_ID to file.clientId.toString())
        val command = NotifyCommand(file.firmId, "$EVENT_PREFIX${threshold.code}", recipients, refs, RecipientAudience.MEMBER)
        events.notifyRequested(null, command)
        return true
    }

    /** The file's preparer and reviewer, ids only, those identity reported deactivated left out; nobody twice. */
    private fun recipients(file: StoredRecord): List<String> {
        val people =
            listOf(AmlFileKind.PREPARED_BY, AmlFileKind.APPROVED_BY)
                .map { file.data.path(it).asText("") }
                .filter { runCatching { UUID.fromString(it) }.isSuccess }
                .distinct()
        return people - inactive.among(file.firmId, people)
    }

    companion object {
        /** The notification keys are this prefix and the threshold's code (notification-service's catalogue). */
        const val EVENT_PREFIX = "compliance.aml.id_expiring_"
        private const val KIND = "kind"
        private const val ID_CARD = "id_card"
        private const val EXPIRES_ON = "expiresOn"
        private const val DOCUMENT_ID = "documentId"
        private const val AML_FILE_ID = "amlFileId"
        private const val CLIENT_ID = "clientId"
    }
}
