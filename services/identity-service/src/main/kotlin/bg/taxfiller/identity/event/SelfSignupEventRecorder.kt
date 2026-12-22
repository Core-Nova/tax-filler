package bg.taxfiller.identity.event

import bg.taxfiller.identity.config.IdentityProperties
import bg.taxfiller.identity.model.SelfSignupVerified
import bg.taxfiller.identity.service.FirmJoinNotifier
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * Records `identity.firm.self_signup_verified.v1` (AF56) in the caller's transaction through identity's outbox: a person
 * who signed up on a firm's public page verified their address, or a signed-in person asked to join the firm. Ids only;
 * practice-service reads the name and the address over HTTP (`GET /v1/internal/self-signups/{signupId}`).
 */
fun interface SelfSignupEventRecorder {
    fun verified(signup: SelfSignupVerified)
}

/** The payload of `identity.firm.self_signup_verified.v1` (contracts/asyncapi/events.yaml): ids, a version and a time. */
data class SelfSignupVerifiedPayload(
    val eventId: UUID,
    val occurredAt: Instant,
    val firmId: UUID,
    /** The person themselves: the sign-up and the join are their own acts. */
    val actorId: UUID,
    val signupId: UUID,
    val userId: UUID,
    val pageVersion: Int,
)

class OutboxSelfSignupEventRecorder(
    private val outbox: OutboxStore,
    private val json: ObjectMapper,
    private val clock: Clock,
) : SelfSignupEventRecorder {
    override fun verified(signup: SelfSignupVerified) {
        val id = UUID.randomUUID()
        val now = clock.instant()
        val payload = SelfSignupVerifiedPayload(id, now, signup.firmId, signup.userId, signup.signupId, signup.userId, signup.pageVersion)
        outbox.add(id, SUBJECT, json.writeValueAsString(payload), now)
    }

    companion object {
        /** Under `identity.firm.>`, so on stream `MEMBERS` with the other firm events. */
        const val SUBJECT = "identity.firm.self_signup_verified.v1"
    }
}

/**
 * `firm_join_existing` (param `link`: `<web app>/firms/by-id/<firmId>/join`) through the identity outbox (OP21): someone
 * signed up on a firm's page with the address of a verified account, which is told to sign in and join instead.
 */
class NotifyFirmJoinNotifier(
    channel: EmailCommandChannel,
    private val props: IdentityProperties,
) : FirmJoinNotifier {
    private val sender = EmailCommandSender(channel, props)

    override fun requestJoin(
        userId: UUID,
        email: String,
        firmId: UUID,
    ) = sender.request(TEMPLATE, userId, email, mapOf("link" to "${props.publicBaseUrl}/firms/by-id/$firmId/join"), REASON)

    companion object {
        const val TEMPLATE = "firm_join_existing"
        const val REASON = "firm.self_signup_existing"
    }
}
