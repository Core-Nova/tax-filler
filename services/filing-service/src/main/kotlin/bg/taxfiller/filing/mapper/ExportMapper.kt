package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.CaseExportDto
import bg.taxfiller.filing.dto.ExportComputationDto
import bg.taxfiller.filing.dto.ExportDetailsDto
import bg.taxfiller.filing.dto.ExportDocumentDto
import bg.taxfiller.filing.dto.ExportOutcomeDto
import bg.taxfiller.filing.dto.FilingExportDto
import bg.taxfiller.filing.model.CaseExport
import bg.taxfiller.filing.model.DocumentExport
import bg.taxfiller.filing.model.StoredComputation
import bg.taxfiller.filing.model.TaxpayerDetails
import org.springframework.stereotype.Component

/** Pure conversion of exported cases to their public shape. */
@Component
class ExportMapper {
    fun toDto(cases: List<CaseExport>) = FilingExportDto(cases.map(::toDto))

    fun toDto(export: CaseExport): CaseExportDto =
        CaseExportDto(
            id = export.case.id,
            taxYear = export.case.taxYear,
            currency = export.case.currency,
            status = export.case.status,
            version = export.case.version,
            rulePackVersion = export.case.rulePackVersion,
            country = export.case.country,
            packVersion = export.case.packVersion,
            createdAt = export.case.createdAt,
            updatedAt = export.case.updatedAt,
            outcome = export.case.outcome?.let { ExportOutcomeDto(it.key, it.reason, it.questionKey) },
            answers = export.answers,
            details = export.details?.let(::details),
            documents = export.documents.map(::document),
            computation = export.computation?.let(::computation),
        )

    private fun details(d: TaxpayerDetails) =
        ExportDetailsDto(
            d.firstName,
            d.middleName,
            d.lastName,
            d.egn,
            d.iban,
            d.address,
            d.phone,
            d.email,
            d.details,
            d.taxResidence,
            d.children.map { ChildDtos.toDto(it, masked = false) },
            d.spouse?.let { ReliefDetailDtos.toDto(it, masked = false) },
            d.repairedHome?.let(ReliefDetailDtos::toDto),
        )

    private fun document(d: DocumentExport) = ExportDocumentDto(d.documentId, d.docType, d.source, d.at, d.fields)

    private fun computation(c: StoredComputation) = ExportComputationDto(c.caseVersion, c.rulePackVersion, c.computedAt, c.result)
}
