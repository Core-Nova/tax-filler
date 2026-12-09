package bg.taxfiller.compliance.model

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

/** 422 `checks_incomplete`: a file is submitted before every check is done and a rating is set; [missing] names them. */
class ChecksIncompleteException(
    missing: List<String>,
) : ProblemException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        "checks_incomplete",
        "Finish the checks and the risk rating first",
        extensions = mapOf("missing" to missing),
    )

/** 422 `extract_too_old`: the register extract of the `reg` check is older than the service takes `[verify]`. */
class ExtractTooOldException : ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, "extract_too_old", "The register extract is too old")
