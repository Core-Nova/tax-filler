package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.LinkCaseResponse
import bg.taxfiller.filing.dto.LinkDecisionRequest
import bg.taxfiller.filing.dto.LinkDecisionResponse
import bg.taxfiller.filing.dto.LinkResultDto
import bg.taxfiller.filing.model.LinkCaseView
import bg.taxfiller.filing.model.LinkDecision
import bg.taxfiller.filing.model.LinkDecisionKind
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpStatus

/** Approval links (AC07) between DTOs and models. Pure: reads the stored result, writes nothing. */
object ApprovalLinkMapper {
    fun toModel(body: LinkDecisionRequest): LinkDecision {
        val kind =
            LinkDecisionKind.fromWire(body.decision)
                ?: throw ProblemException(HttpStatus.BAD_REQUEST, "validation_failed", "Invalid decision", "decision")
        return LinkDecision(kind, body.reason)
    }

    fun toResponse(view: LinkCaseView): LinkCaseResponse {
        val case = view.case
        val result = view.computation?.result
        return LinkCaseResponse(
            caseId = case.id.toString(),
            taxYear = case.taxYear,
            country = case.country,
            currency = case.currency,
            version = case.version,
            status = case.status,
            preparedAt = case.prepared?.at?.toString(),
            preparationId = view.preparationId?.toString(),
            result = result?.let(::headline),
            formRows = result?.get("formRows")?.filter { it["code"]?.asText()?.startsWith(MAIN_FORM) == true }.orEmpty(),
        )
    }

    fun toResponse(
        case: TaxCase,
        kind: LinkDecisionKind,
    ): LinkDecisionResponse = LinkDecisionResponse(case.id.toString(), kind.wire, case.status, case.version)

    private fun headline(result: JsonNode): LinkResultDto {
        val tax = result["tax"]
        return LinkResultDto(
            totalBase = result.text("totalBase"),
            taxableBase = result.text("taxableBase"),
            taxDue = tax?.text("due"),
            withheld = tax?.text("withheld"),
            credits = tax?.text("credits"),
            advancePaid = tax?.text("advancePaid"),
            result = tax?.text("result"),
        )
    }

    private fun JsonNode.text(field: String): String? = get(field)?.takeIf { it.isValueNode && !it.isNull }?.asText()

    private const val MAIN_FORM = "main."
}
