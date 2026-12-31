package bg.taxfiller.filing.service

import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.CaseExport
import bg.taxfiller.filing.model.DocumentExport
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ComputationRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.security.Principal
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * "Export my data" (M14, art. 15 and 20): every case of the caller with its answers, details (opened for the
 * owner), confirmed document values, the last computation, its history and document requests (V49). The owner in person only: the controller declares
 * `account.export` (in-person), so a delegate is refused before this runs. Only counts are logged.
 */
@Service
class AccountExportService(
    private val cases: CaseRepository,
    private val details: TaxpayerDetailsRepository,
    private val detailsMapper: TaxpayerDetailsMapper,
    private val items: ItemRepository,
    private val computations: ComputationRepository,
    private val trail: CaseTrail,
) {
    private val log = LoggerFactory.getLogger(AccountExportService::class.java)

    fun export(principal: Principal): List<CaseExport> {
        val owner = UUID.fromString(principal.subject)
        val result = cases.listFor(owner).map(::exportCase)
        log.info("data exported user={} cases={}", owner, result.size)
        return result
    }

    private fun exportCase(case: TaxCase): CaseExport =
        CaseExport(
            case = case,
            answers = cases.answers(case.id),
            details = details.find(case.id)?.let(detailsMapper::toModel),
            documents = documents(case.id),
            computation = computations.latest(case.id),
            history = trail.history(case.id),
            documentRequests = trail.documentRequests(case.id),
        )

    private fun documents(caseId: UUID): List<DocumentExport> {
        val values = items.forCase(caseId).groupBy { it.documentId }
        return items.documentsForCase(caseId).map { doc ->
            DocumentExport(
                documentId = doc.documentId,
                docType = doc.docType,
                source = if (doc.source == SOURCE_TYPED) "TYPED" else "SCANNED",
                at = doc.at,
                fields = values[doc.documentId].orEmpty().associate { it.key to it.value },
            )
        }
    }

    private companion object {
        const val SOURCE_TYPED = "typed"
    }
}
