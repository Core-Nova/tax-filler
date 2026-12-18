package bg.taxfiller.audit.mapper

import bg.taxfiller.audit.dto.AccessActorDto
import bg.taxfiller.audit.dto.AccessEntryDto
import bg.taxfiller.audit.dto.AccessPageDto
import bg.taxfiller.audit.dto.ChainReportDto
import bg.taxfiller.audit.model.AccessEntry
import bg.taxfiller.audit.model.AccessPage
import bg.taxfiller.audit.model.ChainReport
import bg.taxfiller.security.authz.DecisionRecords

/** Models → response shapes. Pure. */
class AuditDtoMapper {
    fun toDto(page: AccessPage): AccessPageDto = AccessPageDto(page.items.map(::toDto), page.next?.let(AccessCursorCodec::encode))

    fun toDto(report: ChainReport): ChainReportDto =
        ChainReportDto(
            day = report.day.toString(),
            records = report.records,
            ok = report.ok,
            lastHash = report.lastHash,
            brokenAtSeq = report.brokenAtSeq,
            problem = report.problem?.code,
        )

    private fun toDto(entry: AccessEntry): AccessEntryDto =
        AccessEntryDto(
            decisionId = entry.decisionId,
            time = DecisionRecords.formatTime(entry.time),
            actor = AccessActorDto(entry.actor.relationship, entry.actor.bundle, entry.actor.id),
            service = entry.service,
            permission = entry.permission,
            resourceType = entry.resourceType,
            result = entry.result,
            clientId = entry.clientId,
        )
}
