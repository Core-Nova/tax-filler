package bg.taxfiller.work.mapper

import bg.taxfiller.work.dto.ApprovalData
import bg.taxfiller.work.dto.AutomationData
import bg.taxfiller.work.dto.DeadlineData
import bg.taxfiller.work.dto.JobData
import bg.taxfiller.work.dto.JobTemplateData
import bg.taxfiller.work.dto.MeetingData
import bg.taxfiller.work.dto.NraLetterData
import bg.taxfiller.work.dto.RegistrationData
import bg.taxfiller.work.dto.RequestData
import bg.taxfiller.work.dto.SlotData
import bg.taxfiller.work.dto.TaskData
import bg.taxfiller.work.dto.TimeEntryData
import bg.taxfiller.work.dto.TimesheetData
import bg.taxfiller.work.model.ApprovalKind
import bg.taxfiller.work.model.AutomationKind
import bg.taxfiller.work.model.DeadlineKind
import bg.taxfiller.work.model.FieldProblem
import bg.taxfiller.work.model.JobKind
import bg.taxfiller.work.model.JobTemplateKind
import bg.taxfiller.work.model.MeetingKind
import bg.taxfiller.work.model.NraLetterKind
import bg.taxfiller.work.model.RecordDataShape
import bg.taxfiller.work.model.RegistrationKind
import bg.taxfiller.work.model.RequestKind
import bg.taxfiller.work.model.SlotKind
import bg.taxfiller.work.model.TaskKind
import bg.taxfiller.work.model.TimeEntryKind
import bg.taxfiller.work.model.TimesheetKind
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
                RequestKind.type to RequestData::class.java,
                MeetingKind.type to MeetingData::class.java,
                SlotKind.type to SlotData::class.java,
                NraLetterKind.type to NraLetterData::class.java,
                ApprovalKind.type to ApprovalData::class.java,
                DeadlineKind.type to DeadlineData::class.java,
                TimeEntryKind.type to TimeEntryData::class.java,
                TimesheetKind.type to TimesheetData::class.java,
                AutomationKind.type to AutomationData::class.java,
                JobTemplateKind.type to JobTemplateData::class.java,
                RegistrationKind.type to RegistrationData::class.java,
            )
    }
}
