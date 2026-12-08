package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.dto.SignCallback
import bg.taxfiller.practice.model.CallbackReader
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.SignOutcome
import bg.taxfiller.practice.model.ValidationFailedException
import com.fasterxml.jackson.databind.ObjectMapper
import jakarta.validation.Validator
import java.io.IOException

/** [CallbackReader] over the contract's `SignCallback`: parsed, checked with its constraints, mapped to the model. */
class SignCallbackParser(
    private val json: ObjectMapper,
    private val validator: Validator,
) : CallbackReader {
    override fun read(body: ByteArray): SignOutcome {
        val callback =
            try {
                json.readValue(body, SignCallback::class.java)
            } catch (_: IOException) {
                null
            } ?: throw ValidationFailedException("body", "invalid")
        val problems = validator.validate(callback).map { FieldProblem(it.propertyPath.toString(), "invalid") }
        if (problems.isNotEmpty()) throw ValidationFailedException(problems.sortedBy { it.field })
        return SignOutcome(callback.eventId!!, callback.outcome!!, callback.occurredAt, callback.signedDocumentRef)
    }
}
