package bg.taxfiller.practice.event

import bg.taxfiller.messaging.Event
import bg.taxfiller.practice.service.SelfSignupService
import com.fasterxml.jackson.databind.ObjectMapper
import java.util.UUID

/**
 * identity's `identity.firm.self_signup_verified.v1` (AF56, durable `practice-identity-self-signup`): a person who signed
 * up on a firm's public page verified their address. The payload carries ids only; the consumer reads `firmId` and
 * `signupId` and ignores the rest. A payload without them throws, so the consumer retries and finally gives up with a
 * log line naming the subject only.
 */
class SelfSignupListener(
    private val signups: SelfSignupService,
    private val json: ObjectMapper,
) {
    fun onVerified(event: Event) {
        val payload = json.readTree(event.data)
        val firmId = UUID.fromString(payload.path(FIRM_ID).asText())
        val signupId = UUID.fromString(payload.path(SIGNUP_ID).asText())
        signups.verified(firmId, signupId)
    }

    companion object {
        /** identity-service's event; under `identity.firm.>`, so on stream `MEMBERS` (libs/messaging has no constant for it yet). */
        const val SUBJECT = "identity.firm.self_signup_verified.v1"
        private const val FIRM_ID = "firmId"
        private const val SIGNUP_ID = "signupId"
    }
}
