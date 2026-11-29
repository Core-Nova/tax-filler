package bg.taxfiller.submission.service

import bg.taxfiller.security.Principal
import bg.taxfiller.submission.mapper.PreparationMapper
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.submission.repository.PreparationExportRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service

/**
 * "Export my data" (M14): the caller's prepared returns. The owner in person only: the controller declares
 * `account.export` (in-person), so a delegate is refused before this runs. Only a count is logged.
 */
@Service
class PreparationExportService(
    private val repository: PreparationExportRepository,
    private val access: PreparationAccess,
    private val mapper: PreparationMapper,
) {
    private val log = LoggerFactory.getLogger(PreparationExportService::class.java)

    fun export(principal: Principal): List<Preparation> {
        val owner = access.subject(principal)
        val result = repository.listForTaxpayer(owner).map(mapper::toModel)
        log.info("data exported user={} preparations={}", owner, result.size)
        return result
    }
}
