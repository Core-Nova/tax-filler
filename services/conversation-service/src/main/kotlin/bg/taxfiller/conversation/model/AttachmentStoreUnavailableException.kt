package bg.taxfiller.conversation.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus

/**
 * 503 `attachments_unavailable` (AF14): document-service could not take an incoming message's attachments now. Nothing
 * was made; the relay (or the Mailpit poller) brings the message again and the stable keys file nothing twice.
 */
class AttachmentStoreUnavailableException :
    ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "attachments_unavailable", "The attachments cannot be stored now")
