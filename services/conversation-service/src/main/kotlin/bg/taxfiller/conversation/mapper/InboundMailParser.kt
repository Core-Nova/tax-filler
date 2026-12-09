package bg.taxfiller.conversation.mapper

import bg.taxfiller.conversation.dto.InboundMail
import bg.taxfiller.conversation.model.FieldProblem
import bg.taxfiller.conversation.model.InboundAttachmentRef
import bg.taxfiller.conversation.model.InboundMailReader
import bg.taxfiller.conversation.model.InboundMessage
import bg.taxfiller.conversation.model.ValidationFailedException
import com.fasterxml.jackson.core.JsonProcessingException
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.exc.MismatchedInputException
import jakarta.validation.Validator

/**
 * [InboundMailReader] over the contract's `InboundMail`: the body (already verified as the provider's) is read into the
 * DTO and checked with its constraints. Problems name the field and a code, never a value.
 */
class InboundMailParser(
    private val json: ObjectMapper,
    private val validator: Validator,
) : InboundMailReader {
    override fun read(body: ByteArray): InboundMessage {
        val mail =
            try {
                json.readValue(body, InboundMail::class.java) ?: throw ValidationFailedException(BODY, "required")
            } catch (e: MismatchedInputException) {
                throw ValidationFailedException(e.path.joinToString(".") { it.fieldName ?: "[${it.index}]" }.ifEmpty { BODY }, "invalid")
            } catch (_: JsonProcessingException) {
                throw ValidationFailedException(BODY, "invalid")
            }
        val problems =
            validator.validate(mail).map {
                FieldProblem(it.propertyPath.toString(), it.constraintDescriptor.annotation.annotationClass.simpleName ?: "invalid")
            }
        if (problems.isNotEmpty()) throw ValidationFailedException(problems.sortedBy { it.field })
        return InboundMessage(
            providerMessageId = mail.messageId!!.trim(),
            inReplyTo = mail.inReplyTo?.trim()?.takeIf { it.isNotEmpty() },
            from = mail.from!!,
            to = mail.to.orEmpty(),
            subject = mail.subject,
            text = mail.text,
            receivedAt = mail.receivedAt!!,
            attachments = mail.attachments.orEmpty().map { InboundAttachmentRef(it.contentRef!!, it.mimeType, it.sizeBytes) },
        )
    }

    private companion object {
        const val BODY = "body"
    }
}
