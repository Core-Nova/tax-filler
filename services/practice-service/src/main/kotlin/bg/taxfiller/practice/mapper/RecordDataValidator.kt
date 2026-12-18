package bg.taxfiller.practice.mapper

import bg.taxfiller.practice.dto.AssignmentData
import bg.taxfiller.practice.dto.ClientGroupData
import bg.taxfiller.practice.dto.ContactData
import bg.taxfiller.practice.dto.EngagementData
import bg.taxfiller.practice.dto.EntityData
import bg.taxfiller.practice.dto.FactData
import bg.taxfiller.practice.dto.IntakeFormData
import bg.taxfiller.practice.dto.KepData
import bg.taxfiller.practice.dto.LeadData
import bg.taxfiller.practice.dto.PoaData
import bg.taxfiller.practice.dto.PortalAccessData
import bg.taxfiller.practice.dto.ProposalData
import bg.taxfiller.practice.dto.RelatedPersonData
import bg.taxfiller.practice.dto.ServiceData
import bg.taxfiller.practice.model.AssignmentKind
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.ContactKind
import bg.taxfiller.practice.model.EngagementKind
import bg.taxfiller.practice.model.EntityKind
import bg.taxfiller.practice.model.FactKind
import bg.taxfiller.practice.model.FieldProblem
import bg.taxfiller.practice.model.IntakeFormKind
import bg.taxfiller.practice.model.KepKind
import bg.taxfiller.practice.model.LeadKind
import bg.taxfiller.practice.model.PoaKind
import bg.taxfiller.practice.model.PortalAccessKind
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.model.RelatedPersonKind
import bg.taxfiller.practice.model.ServiceKind
import bg.taxfiller.practice.model.ValidationFailedException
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
        return json.valueToTree(value)
    }

    /** The constraint's simple name, as Spring's request validation reports it (`NotBlank`, `Size`). */
    private fun codeOf(annotation: Annotation): String = annotation.annotationClass.simpleName ?: "invalid"

    private companion object {
        val SHAPES: Map<String, Class<*>> =
            mapOf(
                ClientGroupKind.type to ClientGroupData::class.java,
                EntityKind.type to EntityData::class.java,
                ContactKind.type to ContactData::class.java,
                FactKind.type to FactData::class.java,
                AssignmentKind.type to AssignmentData::class.java,
                ServiceKind.type to ServiceData::class.java,
                EngagementKind.type to EngagementData::class.java,
                ProposalKind.type to ProposalData::class.java,
                PoaKind.type to PoaData::class.java,
                KepKind.type to KepData::class.java,
                IntakeFormKind.type to IntakeFormData::class.java,
                PortalAccessKind.type to PortalAccessData::class.java,
                LeadKind.type to LeadData::class.java,
                RelatedPersonKind.type to RelatedPersonData::class.java,
            )
    }
}
