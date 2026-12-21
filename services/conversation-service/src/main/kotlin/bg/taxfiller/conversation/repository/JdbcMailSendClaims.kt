package bg.taxfiller.conversation.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/** Where a claimed hand-over of a firm e-mail stands (`mail_send_claim.state`). */
enum class ClaimState(
    val wire: String,
) {
    /** Handed over or about to be, no outcome recorded: never send again by itself. */
    CLAIMED("claimed"),

    /** The provider took the mail; only the local finish is left. */
    ACCEPTED("accepted"),

    /** Finished: the mail is `sent`. */
    SENT("sent"),
}

/** One claim: its state, where the mail goes back to when the provider refused it, and when it was made. */
data class SendClaim(
    val state: ClaimState,
    val fromStatus: String,
    val claimedAt: Instant,
)

/**
 * The committed claim before a firm e-mail is handed to the mail provider (AX08). All calls run in the firm's
 * transaction (row-level security on `firm_id`); each state change is a compare-and-set on the state it leaves, so two
 * callers can never both win. Ids, a state and times only.
 */
interface MailSendClaims {
    /** Makes the claim; false when the mail already has one (nothing is changed). */
    fun claim(
        firmId: UUID,
        mailId: UUID,
        fromStatus: String,
        now: Instant,
    ): Boolean

    fun find(
        firmId: UUID,
        mailId: UUID,
    ): SendClaim?

    /** `claimed` to `accepted`: the provider took the mail. False when the claim is not `claimed` any more. */
    fun accepted(
        firmId: UUID,
        mailId: UUID,
    ): Boolean

    /** To `sent` from any state (the mail is finished, or a member confirmed it went out). */
    fun settled(
        firmId: UUID,
        mailId: UUID,
        now: Instant,
    )

    /** Deletes a `claimed` claim (the provider refused the mail before accepting it); false when it is not `claimed`. */
    fun release(
        firmId: UUID,
        mailId: UUID,
    ): Boolean

    /** Deletes the claim in any state (a member confirmed the mail was not sent). */
    fun forget(
        firmId: UUID,
        mailId: UUID,
    )
}

class JdbcMailSendClaims(
    private val jdbc: JdbcClient,
) : MailSendClaims {
    override fun claim(
        firmId: UUID,
        mailId: UUID,
        fromStatus: String,
        now: Instant,
    ): Boolean =
        jdbc
            .sql(
                "insert into mail_send_claim (firm_id, mail_id, state, from_status, claimed_at) values (?, ?, ?, ?, ?) " +
                    "on conflict do nothing",
            ).params(firmId, mailId, ClaimState.CLAIMED.wire, fromStatus, Timestamp.from(now))
            .update() == 1

    override fun find(
        firmId: UUID,
        mailId: UUID,
    ): SendClaim? =
        jdbc
            .sql("select state, from_status, claimed_at from mail_send_claim where firm_id = ? and mail_id = ?")
            .params(firmId, mailId)
            .query { rs, _ ->
                SendClaim(
                    ClaimState.entries.first { it.wire == rs.getString("state") },
                    rs.getString("from_status"),
                    rs.getTimestamp("claimed_at").toInstant(),
                )
            }.optional()
            .orElse(null)

    override fun accepted(
        firmId: UUID,
        mailId: UUID,
    ): Boolean =
        jdbc
            .sql("update mail_send_claim set state = ? where firm_id = ? and mail_id = ? and state = ?")
            .params(ClaimState.ACCEPTED.wire, firmId, mailId, ClaimState.CLAIMED.wire)
            .update() == 1

    override fun settled(
        firmId: UUID,
        mailId: UUID,
        now: Instant,
    ) {
        jdbc
            .sql("update mail_send_claim set state = ?, settled_at = ? where firm_id = ? and mail_id = ?")
            .params(ClaimState.SENT.wire, Timestamp.from(now), firmId, mailId)
            .update()
    }

    override fun release(
        firmId: UUID,
        mailId: UUID,
    ): Boolean =
        jdbc
            .sql("delete from mail_send_claim where firm_id = ? and mail_id = ? and state = ?")
            .params(firmId, mailId, ClaimState.CLAIMED.wire)
            .update() == 1

    override fun forget(
        firmId: UUID,
        mailId: UUID,
    ) {
        jdbc
            .sql("delete from mail_send_claim where firm_id = ? and mail_id = ?")
            .params(firmId, mailId)
            .update()
    }
}
