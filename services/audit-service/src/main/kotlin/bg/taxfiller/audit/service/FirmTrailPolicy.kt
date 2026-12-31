package bg.taxfiller.audit.service

import bg.taxfiller.audit.repository.FirmRecordReader
import bg.taxfiller.messaging.KeptRecords
import bg.taxfiller.records.erasure.ErasurePolicy
import bg.taxfiller.records.erasure.ErasureScope
import java.time.LocalDate

/**
 * V48 (ADR 0007): nothing in the trail stands against the deletion of a firm or client group, and nothing of it is deleted.
 * The confirmation says how many records stay and the day the retention job ([RetentionService]) removes the last of them.
 */
class FirmTrailPolicy(
    private val records: FirmRecordReader,
    private val retentionYears: Int,
) : ErasurePolicy {
    override fun reasonsAgainst(scope: ErasureScope): List<String> = emptyList()

    override fun kept(scope: ErasureScope): List<KeptRecords> {
        val count = records.count(scope.firmId, scope.clientId)
        val newest = count.newest ?: return emptyList()
        return listOf(KeptRecords(ACCESS_LOG, count.records, LocalDate.of(newest.year + retentionYears + 1, 1, 1)))
    }

    companion object {
        /** The code of what stays (contract `kept.reason`). */
        const val ACCESS_LOG = "access_log"
    }
}
