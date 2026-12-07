package bg.taxfiller.records

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus

/** The 409s of the record pattern (contract `ConflictProblem`). Extension members hold codes and numbers only. */
class RecordChangedException(
    currentVersion: Int,
) : ProblemException(
        HttpStatus.CONFLICT,
        "record_changed",
        "The record changed since you read it",
        extensions = mapOf("currentVersion" to currentVersion),
    )

class RecordLockedException(
    reason: LockReason,
) : ProblemException(
        HttpStatus.CONFLICT,
        "record_locked",
        "The record can no longer change",
        extensions = mapOf("lockReason" to reason.key),
    )

class TransitionNotAllowedException(
    from: String,
    to: String,
) : ProblemException(HttpStatus.CONFLICT, "transition_not_allowed", "Not possible from $from to $to")

class DeleteNotAllowedException(
    reason: String,
) : ProblemException(HttpStatus.CONFLICT, "delete_not_allowed", "The record cannot be deleted", extensions = mapOf("reason" to reason))

class DuplicateRecordException : ProblemException(HttpStatus.CONFLICT, "duplicate", "Such a record already exists")

/** `If-Match` is missing or not a quoted version: 428, so a client never overwrites blind. */
class PreconditionRequiredException :
    ProblemException(HttpStatus.PRECONDITION_REQUIRED, "if_match_required", "Send the version you read in If-Match")

/** The same `Idempotency-Key` with another body. */
class IdempotencyKeyReusedException :
    ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, "idempotency_key_reused", "This key was used for another request")
