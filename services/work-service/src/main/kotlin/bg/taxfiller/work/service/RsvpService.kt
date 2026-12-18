package bg.taxfiller.work.service

import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.work.model.FeatureFlags
import bg.taxfiller.work.model.Response
import bg.taxfiller.work.repository.CalendarStore
import org.springframework.http.HttpStatus
import java.time.Clock
import java.util.UUID

/** What a recorded one-click answer says: the meeting and the answer. */
data class RsvpResult(
    val meetingId: UUID,
    val response: Response,
)

/**
 * The one-click accept and decline links of an invitation (AF16, no sign-in; the signed token is the proof). A link
 * names one meeting, one invited account and one answer and works once: a replay is 409 `link_used`, a link past its
 * end is 410 `link_expired`, one made for an older version of the meeting (its time or place changed, the newer
 * invitation has newer links) is 410 `link_superseded`, a cancelled meeting is 409 `meeting_cancelled`, a bad
 * signature is 400 `link_invalid`. The firm is the token's: its flag `firm.calendar` is checked here, since there is no
 * session. Answers by mail (iTIP `REPLY`) are not read: that needs the inbound mail of AF14.
 */
class RsvpService(
    private val transactions: FirmTransactions,
    private val store: CalendarStore,
    private val tokens: RsvpTokens,
    private val flags: FeatureFlags,
    private val clock: Clock,
) {
    fun answer(token: String): RsvpResult {
        val claims =
            when (val check = tokens.check(token)) {
                is RsvpCheck.Valid -> check.claims
                is RsvpCheck.Expired -> throw problem(HttpStatus.GONE, "link_expired", "This link has expired")
                RsvpCheck.Invalid -> throw problem(HttpStatus.BAD_REQUEST, "link_invalid", "This link is not valid")
            }
        if (!flags.enabled(FeatureFlags.CALENDAR, claims.firmId.toString(), emptySet())) throw NotFoundException()
        return transactions.inFirm(claims.firmId) {
            val meeting = store.find(claims.firmId, claims.meetingId, true) ?: throw problem(HttpStatus.GONE, "link_superseded", GONE)
            if (meeting.cancelled) throw problem(HttpStatus.CONFLICT, "meeting_cancelled", "The meeting is cancelled")
            if (claims.sequence < meeting.sequence || meeting.attendee(claims.accountId) == null) {
                throw problem(HttpStatus.GONE, "link_superseded", GONE)
            }
            if (!store.markRsvpUsed(claims.firmId, meeting.id, claims.tokenId, clock.instant())) {
                throw problem(HttpStatus.CONFLICT, "link_used", "This link was already used")
            }
            store.respond(claims.firmId, meeting.id, claims.accountId, claims.response, clock.instant())
            RsvpResult(meeting.id, claims.response)
        }
    }

    private fun problem(
        status: HttpStatus,
        code: String,
        title: String,
    ) = ProblemException(status, code, title)

    private companion object {
        const val GONE = "A newer invitation replaced this link"
    }
}
