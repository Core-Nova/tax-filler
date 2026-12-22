package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.repository.ContactConsents
import java.util.UUID

/**
 * A contact as the firm reads it also shows the contact's last decision on the firm's news (AF56, flag
 * `portal.self_signup`): `newsConsent {decision, textVersion, decidedAt}`, derived on read, never stored on the contact
 * and never written by a member. A contact who never decided has none. Everything else is [inner]'s.
 */
class NewsConsentRules(
    private val inner: RecordRules,
    private val consents: ContactConsents,
    private val flags: FeatureFlags,
) : RecordRules by inner {
    override fun decorate(
        firmId: UUID,
        records: List<StoredRecord>,
    ): List<StoredRecord> {
        val shown = inner.decorate(firmId, records)
        if (shown.isEmpty() || !flags.enabled(FeatureFlags.SELF_SIGNUP, firmId.toString(), emptySet())) return shown
        val decisions = consents.current(firmId, shown.map { it.id })
        return shown.map { record ->
            val decision = decisions[record.id] ?: return@map record
            val data = record.data.deepCopy()
            data
                .putObject(NEWS_CONSENT)
                .put(DECISION, decision.decision)
                .put(TEXT_VERSION, decision.textVersion)
                .put(DECIDED_AT, decision.decidedAt.toString())
            record.copy(data = data)
        }
    }

    companion object {
        const val NEWS_CONSENT = "newsConsent"
        private const val DECISION = "decision"
        private const val TEXT_VERSION = "textVersion"
        private const val DECIDED_AT = "decidedAt"
    }
}
