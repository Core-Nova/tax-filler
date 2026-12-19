package bg.taxfiller.conversation.mapper

import bg.taxfiller.conversation.dto.DeliveryEventBatch
import bg.taxfiller.conversation.dto.DeliveryEventItem
import bg.taxfiller.conversation.model.BounceClass
import bg.taxfiller.conversation.model.DeliveryReport
import bg.taxfiller.conversation.model.DeliveryReportReader
import bg.taxfiller.conversation.model.FieldProblem
import bg.taxfiller.conversation.model.MailSignal
import bg.taxfiller.conversation.model.ValidationFailedException
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.exc.MismatchedInputException
import jakarta.validation.Validator

/**
 * [DeliveryReportReader] over our own provider-neutral `DeliveryEventBatch` (the adapter a real vendor's format would
 * replace): the body (already verified as the provider's) is read into the DTO and checked with its constraints; a
 * bounce needs its class. Problems name the field and a code, never a value.
 */
class DeliveryEventParser(
    private val json: ObjectMapper,
    private val validator: Validator,
) : DeliveryReportReader {
    override fun read(body: ByteArray): List<DeliveryReport> {
        val batch =
            runCatching { json.readValue(body, DeliveryEventBatch::class.java) }
                .getOrElse { throw ValidationFailedException(fieldOf(it), "invalid") }
                ?: throw ValidationFailedException(BODY, "required")
        val problems =
            validator.validate(batch).map {
                FieldProblem(it.propertyPath.toString(), it.constraintDescriptor.annotation.annotationClass.simpleName ?: "invalid")
            } + missingClasses(batch)
        if (problems.isNotEmpty()) throw ValidationFailedException(problems.sortedBy { it.field })
        return batch.events!!.map(::report)
    }

    /** The field a body that does not read names (`events[0].occurredAt`), else the body itself. */
    private fun fieldOf(error: Throwable): String =
        (error as? MismatchedInputException)
            ?.path
            ?.joinToString(".") { it.fieldName ?: "[${it.index}]" }
            ?.takeIf { it.isNotEmpty() } ?: BODY

    private fun missingClasses(batch: DeliveryEventBatch): List<FieldProblem> =
        batch.events.orEmpty().mapIndexedNotNull { index, event ->
            FieldProblem("events[$index].bounceClass", "required").takeIf { event.type == BOUNCED && event.bounceClass == null }
        }

    private fun report(event: DeliveryEventItem): DeliveryReport {
        val signal = MailSignal.ofWire(event.type!!)!!
        return DeliveryReport(
            eventId = event.eventId!!.trim(),
            providerMessageId = event.messageId!!.trim(),
            signal = signal,
            occurredAt = event.occurredAt!!,
            bounceClass = if (signal == MailSignal.BOUNCED) event.bounceClass?.let(BounceClass::ofCode) else null,
        )
    }

    private companion object {
        const val BODY = "body"
        const val BOUNCED = "bounced"
    }
}
