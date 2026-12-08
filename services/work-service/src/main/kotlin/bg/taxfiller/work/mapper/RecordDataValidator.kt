package bg.taxfiller.work.mapper

import bg.taxfiller.work.dto.JobData
import bg.taxfiller.work.dto.TaskData
import bg.taxfiller.work.model.FieldProblem
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.RecordDataShape
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.model.ValidationFailedException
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
                JobKind.type to JobData::class.java,
                TaskKind.type to TaskData::class.java,
            )
    }
}
