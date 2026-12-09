package bg.taxfiller.conversation.mapper

import bg.taxfiller.conversation.dto.MailData
import bg.taxfiller.conversation.dto.MailboxData
import bg.taxfiller.conversation.dto.MessageData
import bg.taxfiller.conversation.dto.TemplateData
import bg.taxfiller.conversation.dto.ThreadData
import bg.taxfiller.conversation.dto.TriageItemData
import bg.taxfiller.conversation.model.FieldProblem
import bg.taxfiller.conversation.model.MailKind
import bg.taxfiller.conversation.model.MailboxKind
import bg.taxfiller.conversation.model.MessageKind
import bg.taxfiller.conversation.model.RecordDataShape
import bg.taxfiller.conversation.model.TemplateKind
import bg.taxfiller.conversation.model.ThreadKind
import bg.taxfiller.conversation.model.TriageItemKind
import bg.taxfiller.conversation.model.ValidationFailedException
import com.fasterxml.jackson.core.JsonProcessingException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.exc.MismatchedInputException
import com.fasterxml.jackson.databind.node.ObjectNode
import jakarta.validation.Validator

/**
 * [RecordDataShape] over the `*Data` DTOs: the data is read into the type's DTO (unknown fields dropped), checked with
 * its bean-validation constraints and written back, so what is stored is always the contract's shape.
 */
class RecordDataValidator(
    private val json: ObjectMapper,
    private val validator: Validator,
) : RecordDataShape {
    override fun normalise(
        type: String,
        data: JsonNode,
    ): ObjectNode {
        val shape = SHAPES[type] ?: error("no data shape for record type '$type'")
        val value =
            try {
                json.treeToValue(data, shape)
            } catch (e: MismatchedInputException) {
                throw ValidationFailedException(e.path.joinToString(".") { it.fieldName ?: "[${it.index}]" }.ifEmpty { "data" }, "invalid")
            } catch (_: JsonProcessingException) {
                throw ValidationFailedException("data", "invalid")
            }
        val problems =
            validator
                .validate(
                    value,
                ).map { FieldProblem(it.propertyPath.toString(), codeOf(it.constraintDescriptor.annotation)) }
        if (problems.isNotEmpty()) throw ValidationFailedException(problems.sortedBy { it.field })
        // through text, so a number reads back as the same node type the stored JSON gives (2, not 2.0 or a decimal node)
        return json.readTree(json.writeValueAsString(value)) as ObjectNode
    }

    /** The constraint's simple name, as Spring's request validation reports it (`NotBlank`, `Size`). */
    private fun codeOf(annotation: Annotation): String = annotation.annotationClass.simpleName ?: "invalid"

    private companion object {
        val SHAPES: Map<String, Class<*>> =
            mapOf(
                MailboxKind.type to MailboxData::class.java,
                TriageItemKind.type to TriageItemData::class.java,
                ThreadKind.type to ThreadData::class.java,
                MessageKind.type to MessageData::class.java,
                MailKind.type to MailData::class.java,
                TemplateKind.type to TemplateData::class.java,
            )
    }
}
