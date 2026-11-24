package bg.taxfiller.submission.service

import bg.taxfiller.security.Principal
import bg.taxfiller.submission.mapper.PreparationMapper
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.submission.repository.PreparationExportRepository
import bg.taxfiller.web.ForbiddenException
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service

/** "Export my data" (M14): the caller's prepared returns. The owner in person only; a delegate is refused. Only a count is logged. */
@Service
class PreparationExportService(
    private val repository: PreparationExportRepository,
    private val access: PreparationAccess,
    private val mapper: PreparationMapper,
) {
    private val log = LoggerFactory.getLogger(PreparationExportService::class.java)

    fun export(principal: Principal): List<Preparation> {
        if (principal.isDelegated) throw ForbiddenException("owner_in_person_required")
        val owner = access.subject(principal)
        val result = repository.listForTaxpayer(owner).map(mapper::toModel)
        log.info("data exported user={} preparations={}", owner, result.size)
        return result
    }
}
