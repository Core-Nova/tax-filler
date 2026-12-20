package bg.taxfiller.practice.service

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.model.FeeLetter
import bg.taxfiller.practice.repository.FeeLetterRepository
import bg.taxfiller.practice.repository.ProposalFlow
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** How the letter behaves: the notice before a changed fee applies, in days. */
data class FeeLetterSettings(
    /** `[verify]`: contract law and the engagement letter decide the notice a fee change needs; this is the firm's configured minimum. */
    val noticeDays: Int = 14,
)

/** The proposal a letter is about, as the fee change or the send sees it; [data] is the proposal's data after the change. */
data class LetterSubject(
    val firmId: UUID,
    val clientId: UUID,
    val proposalId: UUID,
    val data: JsonNode,
    val at: Instant,
)

/** What the percent fee change asks of the letter: write or rewrite the proposal's draft letter. */
fun interface FeeLetterDrafting {
    fun draft(subject: LetterSubject)
}

/** What sending a proposal asks of the letter: freeze it and tell the client's portal contacts. */
fun interface FeeLetterIssuing {
    fun issue(subject: LetterSubject)
}

/**
 * The fee-change letter (AF36, flag `firm.proposals`, checked by the callers): drafted when the firm applies a percent
 * change to a draft proposal, sent with the proposal, read-only from then on. It runs inside the caller's firm
 * transaction. The client is told once, at the send, with `practice.proposal.fee_letter` to the client group's active
 * portal accounts: ids only (proposal, client, letter), never an amount, a name or a tax figure.
 */
class FeeLetterService(
    private val letters: FeeLetterRepository,
    private val flow: ProposalFlow,
    private val events: PracticeEventRecorder,
    private val currencies: CurrencyCalendar,
    private val settings: FeeLetterSettings,
) : FeeLetterDrafting,
    FeeLetterIssuing {
    override fun draft(subject: LetterSubject) {
        if (!write(subject)) letters.deleteDraft(subject.firmId, subject.proposalId)
    }

    override fun issue(subject: LetterSubject) {
        if (!write(subject)) {
            letters.deleteDraft(subject.firmId, subject.proposalId)
            return
        }
        val sent = letters.markSent(subject.firmId, subject.proposalId, subject.at) ?: return
        val accounts = flow.portalAccounts(subject.firmId, subject.clientId)
        if (accounts.isEmpty()) return
        events.notifyRequested(subject.firmId, NOTIFY_KEY, accounts, refsOf(sent), RecipientAudience.CONTACT)
    }

    /** Writes the draft from the proposal's data; false when no line's fee changed (then there is no letter). */
    private fun write(subject: LetterSubject): Boolean {
        val today = LocalDate.ofInstant(subject.at, SOFIA)
        val lines = FeeLetterRules.lines(subject.data, today, settings.noticeDays, currencies)
        if (lines.isEmpty()) return false
        val letter =
            FeeLetter(
                UUID.randomUUID(),
                subject.firmId,
                subject.clientId,
                subject.proposalId,
                FeeLetter.DRAFT,
                lines,
                subject.at,
                subject.at,
                null,
            )
        letters.saveDraft(letter)
        return true
    }

    private fun refsOf(letter: FeeLetter) =
        mapOf("proposalId" to letter.proposalId.toString(), "clientId" to letter.clientId.toString(), "letterId" to letter.id.toString())

    companion object {
        const val NOTIFY_KEY = "practice.proposal.fee_letter"
        private val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
