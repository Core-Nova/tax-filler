package bg.taxfiller.submission.mapper

import bg.taxfiller.submission.dto.ExportPreparationDto
import bg.taxfiller.submission.dto.SubmissionExportDto
import bg.taxfiller.submission.model.Preparation
import org.springframework.stereotype.Component

/** Pure conversion of exported preparations to their public shape. */
@Component
class ExportMapper(
    private val preparations: PreparationMapper,
) {
    fun toDto(models: List<Preparation>) = SubmissionExportDto(models.map(::toDto))

    private fun toDto(model: Preparation): ExportPreparationDto {
        val response = preparations.toResponse(model)
        return ExportPreparationDto(
            id = response.id,
            caseId = response.caseId,
            taxYear = response.taxYear,
            currency = response.currency,
            caseVersion = response.caseVersion,
            rulePackVersion = response.rulePackVersion,
            status = response.status,
            createdAt = response.createdAt,
            channels = response.channels,
            electronicOnly = response.electronicOnly,
            pdfPath = "/v1/preparations/${response.id}/form.pdf",
        )
    }
}
