package bg.taxfiller.practice.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus

/** One refused field: its name and a stable code (`required`, `not_found`, `immutable`, ...). Never its value. */
data class FieldProblem(
    val field: String,
    val code: String,
)

/**
 * 400 `validation_failed` raised by the service itself (a merged patch, a reference to another record, a list
 * filter), with the same `errors` member Spring's request validation writes.
 */
class ValidationFailedException(
    errors: List<FieldProblem>,
) : ProblemException(
        HttpStatus.BAD_REQUEST,
        "validation_failed",
        "Some fields are not valid",
        extensions = mapOf("errors" to errors.map { mapOf("field" to it.field, "code" to it.code) }),
    ) {
    constructor(field: String, code: String) : this(listOf(FieldProblem(field, code)))
}

/**
 * 409 `clearance_required` (V47): the firm's own check of this client is not finished, so no proposal is sent and no work
 * starts. Only a member ever gets it; it does not say what the check is or how it stands.
 */
class ClearanceRequiredException :
    ProblemException(HttpStatus.CONFLICT, "clearance_required", "Finish the firm's checks for this client first")

/** 401 `invalid_signature`: an e-signature callback that is not signed with the provider's key. */
class InvalidSignatureException : ProblemException(HttpStatus.UNAUTHORIZED, "invalid_signature", "The callback signature is not valid")

/** 503 `identity_unavailable`: identity-service did not make the portal invitation, so nothing changed. */
class IdentityUnavailableException :
    ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "identity_unavailable", "The invitation could not be sent now")
