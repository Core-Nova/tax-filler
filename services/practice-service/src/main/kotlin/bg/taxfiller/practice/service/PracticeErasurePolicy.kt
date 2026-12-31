package bg.taxfiller.practice.service

import bg.taxfiller.practice.repository.ClientEvidenceReader
import bg.taxfiller.records.erasure.ErasurePolicy
import bg.taxfiller.records.erasure.ErasureReasons
import bg.taxfiller.records.erasure.ErasureScope
import java.time.Clock
import java.time.Period
import java.time.ZoneId

/**
 * V48 (ADR 0007): practice-service owns the client groups, so it says whether there is one and whether the firm is done with
 * it. What was signed or approved is evidence of the firm's contract and stays [evidence] after the relationship ended
 * (`[verify]`, a proposal: the general limitation period, чл. 110 ЗЗД). When the firm itself leaves, only money it owes a
 * consumer stands against it.
 */
class PracticeErasurePolicy(
    private val clients: ClientEvidenceReader,
    private val evidence: Period,
    private val zone: ZoneId,
    private val clock: Clock,
) : ErasurePolicy {
    override fun reasonsAgainst(scope: ErasureScope): List<String> {
        val owed = if (clients.hasOpenWithdrawal(scope.firmId, scope.clientId)) listOf(ErasureReasons.REFUND_OWED) else emptyList()
        val client = scope.clientId ?: return owed
        val known = clients.of(scope.firmId, client) ?: return listOf(ErasureReasons.CLIENT_UNKNOWN)
        val since = known.formerSince ?: return owed + ErasureReasons.CLIENT_ACTIVE
        val until = since.atZone(zone).toLocalDate().plus(evidence)
        val running =
            known.signed &&
                !clock
                    .instant()
                    .atZone(zone)
                    .toLocalDate()
                    .isAfter(until)
        return if (running) owed + ErasureReasons.RETENTION_RUNNING else owed
    }
}
