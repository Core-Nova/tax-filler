package bg.taxfiller.practice.service

import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.Authorities
import bg.taxfiller.practice.model.ExpiryThreshold
import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.repository.AuthorityAlerts
import bg.taxfiller.practice.repository.ExpiringItem
import bg.taxfiller.records.AccessProjection
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** What the sweep reads and writes besides the clock: the alert register, the member projection and the events. */
data class AuthoritySweepParts(
    val alerts: AuthorityAlerts,
    val projection: AccessProjection,
    val events: PracticeEventRecorder,
)

/**
 * The daily expiry sweep of powers of attorney and KEP certificates (AF33, flag `firm.authorities`): thirty days, seven
 * days and the day of the expiry (or later, once) each send `notify.requested` to the entity's lead and to the holder
 * (an active member; a firm's power or a contact's certificate has the lead only), through the notification catalogue
 * (`practice.poa.expiring_*`, `practice.kep.expiring_*`). Days are Europe/Sofia days. A pass that finds an item already
 * past a threshold sends the sharpest one only, and `authority_alert` makes a repeat pass send nothing. An item with
 * nobody to tell is left unmarked, so it is announced once somebody is assigned. Ids only in the payload.
 */
class AuthoritySweepService(
    private val parts: AuthoritySweepParts,
    private val transactions: FirmTransactions,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    /** One pass for today in Sofia; returns how many alerts it sent. */
    fun runOnce(): Int = runOn(LocalDate.now(clock.withZone(SOFIA)))

    /** One pass as of [today]. */
    fun runOn(today: LocalDate): Int {
        val until = today.plusDays(Authorities.FIRST_WARNING.toLong())
        val firms = transactions.withoutFirm { parts.alerts.firmsExpiringBy(until) }.distinct()
        return firms
            .filter { flags.enabled(FeatureFlags.AUTHORITIES, it.toString(), emptySet()) }
            .sumOf { firm -> transactions.inFirm(firm) { sweepFirm(firm, today, until) } }
    }

    private fun sweepFirm(
        firm: UUID,
        today: LocalDate,
        until: LocalDate,
    ): Int = parts.alerts.expiring(firm, until).count { announce(firm, it, today) }

    private fun announce(
        firm: UUID,
        item: ExpiringItem,
        today: LocalDate,
    ): Boolean {
        val threshold = ExpiryThreshold.reached(item.expiresOn, today) ?: return false
        val recipients = recipients(firm, item)
        if (recipients.isEmpty()) return false
        if (!parts.alerts.markSent(firm, item, threshold.code, clock.instant())) return false
        val idRef = (if (item.type == POA) POA_ID else KEP_ID) to item.id.toString()
        val refs = mapOf(idRef) + clientRef(item)
        parts.events.notifyRequested(firm, "practice.${item.type}.expiring_${threshold.code}", recipients, refs, RecipientAudience.MEMBER)
        return true
    }

    private fun clientRef(item: ExpiringItem): Map<String, String> = item.clientId?.let { mapOf(CLIENT_ID to it.toString()) }.orEmpty()

    /** The client group's lead and the member holder, each only while an active member; nobody twice. */
    private fun recipients(
        firm: UUID,
        item: ExpiringItem,
    ): List<String> {
        val lead = item.clientId?.let { parts.alerts.leadOf(firm, it) }
        return listOfNotNull(lead, item.holderId)
            .filter { it.isNotBlank() }
            .distinct()
            .filter { parts.projection.isActiveMember(firm, it) }
    }

    companion object {
        const val POA = "poa"
        const val POA_ID = "poaId"
        const val KEP_ID = "kepId"
        const val CLIENT_ID = "clientId"
        private val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
