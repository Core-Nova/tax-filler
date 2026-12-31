package bg.taxfiller.filing.mapper

import bg.taxfiller.filing.dto.CaseExportDto
import bg.taxfiller.filing.dto.ExportComputationDto
import bg.taxfiller.filing.dto.ExportDetailsDto
import bg.taxfiller.filing.dto.ExportDocumentDto
import bg.taxfiller.filing.dto.ExportHistoryDto
import bg.taxfiller.filing.dto.ExportOutcomeDto
import bg.taxfiller.filing.dto.FilingExportDto
import bg.taxfiller.filing.model.ActorRole
import bg.taxfiller.filing.model.CaseExport
import bg.taxfiller.filing.model.CaseHistoryEvent
import bg.taxfiller.filing.model.DocumentExport
import bg.taxfiller.filing.model.StoredComputation
import bg.taxfiller.filing.model.TaxpayerDetails
import org.springframework.stereotype.Component
import java.util.UUID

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
            kind = export.case.kind,
            originalCaseId = export.case.originalCaseId,
            originalVersion = export.case.originalVersion,
            statusNote = export.case.statusNote,
            submittedAt = export.case.submittedAt,
            filedAt = export.case.filed?.at,
            paidOn = export.case.paidOn,
            history = export.history.map { history(it, export.case.taxpayerId) },
            documentRequests = export.documentRequests.map(DocumentRequestMapper::toDto),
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

    private fun history(
        event: CaseHistoryEvent,
        taxpayerId: UUID,
    ) = ExportHistoryDto(
        seq = event.seq,
        kind = event.kind.wire,
        at = event.occurredAt,
        caseVersion = event.caseVersion,
        subject = event.subject,
        actorRole = ActorRole.ofEntry(event.actorRole, event.actorId, taxpayerId).wire,
        before = event.old,
        after = event.new,
    )

    private fun document(d: DocumentExport) = ExportDocumentDto(d.documentId, d.docType, d.source, d.at, d.fields)

    private fun computation(c: StoredComputation) = ExportComputationDto(c.caseVersion, c.rulePackVersion, c.computedAt, c.result)
}
